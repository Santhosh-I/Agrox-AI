const form = document.querySelector('#upload-form');
const input = document.querySelector('#image-input');
const zone = document.querySelector('#drop-zone');
const button = document.querySelector('#analyze-button');
const message = document.querySelector('#form-message');
const empty = document.querySelector('#upload-empty');
const preview = document.querySelector('#upload-preview');
const previewImage = document.querySelector('#preview-image');
const fileName = document.querySelector('#file-name');
const placeholder = document.querySelector('#result-placeholder');
const result = document.querySelector('#result-content');
let selectedFile = null;
let previewUrl = null;
const MAX_UPLOAD_SIDE = 1024;

function showError(text) {
  message.textContent = text;
  message.hidden = false;
}

function setFile(file) {
  message.hidden = true;
  if (!file) return;
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type) || file.size > 8 * 1024 * 1024) {
    selectedFile = null;
    button.disabled = true;
    preview.hidden = true;
    empty.hidden = false;
    fileName.textContent = 'No photo selected';
    return showError(!allowed.includes(file.type) ? 'Choose a JPG, PNG, or WebP image.' : 'Choose a photo under 8 MB.');
  }
  selectedFile = file;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(file);
  previewImage.src = previewUrl;
  preview.hidden = false;
  empty.hidden = true;
  fileName.textContent = file.name;
  button.disabled = false;
  placeholder.hidden = false;
  result.hidden = true;
}

zone.addEventListener('click', () => input.click());
zone.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    input.click();
  }
});
input.addEventListener('change', () => setFile(input.files[0]));
['dragenter', 'dragover'].forEach(name => zone.addEventListener(name, event => {
  event.preventDefault();
  zone.classList.add('drag-over');
}));
['dragleave', 'drop'].forEach(name => zone.addEventListener(name, event => {
  event.preventDefault();
  zone.classList.remove('drag-over');
}));
zone.addEventListener('drop', event => setFile(event.dataTransfer.files[0]));

async function prepareImageForUpload(file) {
  let image;
  let imageUrl;
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        image = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        // Fall back to a normal image element on browsers without this option.
      }
    }
    if (!image) {
      imageUrl = URL.createObjectURL(file);
      image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = imageUrl;
      });
    }

    const width = image.width || image.naturalWidth;
    const height = image.height || image.naturalHeight;
    const scale = Math.min(1, MAX_UPLOAD_SIDE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare this photo. Please try another image.');
    context.fillStyle = '#f5f7f0';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Could not prepare this photo. Please try another image.');
    return blob;
  } finally {
    image?.close?.();
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!selectedFile) return showError('Choose a leaf photo to analyze.');
  message.hidden = true;
  button.disabled = true;
  button.firstChild.textContent = 'Preparing photo... ';
  const payload = new FormData();
  try {
    const upload = await prepareImageForUpload(selectedFile);
    payload.append('image', upload, 'leaf-upload.jpg');
    button.firstChild.textContent = 'Analyzing... ';
    const response = await fetch('/predict', { method: 'POST', body: payload });
    const body = await response.text();
    let data = null;
    if (body) {
      try {
        data = JSON.parse(body);
      } catch {
        // A proxy or crashed server can return HTML or an incomplete response.
      }
    }
    if (!response.ok) {
      const temporary = [502, 503, 504].includes(response.status);
      const fallback = temporary
        ? `Analysis server is temporarily unavailable (HTTP ${response.status}). Please retry in a minute.`
        : `Analysis failed (HTTP ${response.status}). Please try again.`;
      throw new Error(data?.error || fallback);
    }
    if (!Array.isArray(data?.results) || data.results.length === 0) {
      throw new Error('The server returned an empty or invalid result. Please try again.');
    }
    renderResults(data.results);
  } catch (error) {
    showError(error.message || 'Could not connect to the server. Please try again.');
  } finally {
    button.disabled = false;
    button.firstChild.textContent = 'Analyze leaf ';
  }
});

function renderResults(results) {
  const best = results[0];
  const state = document.querySelector('#result-state');
  state.textContent = best.healthy ? 'Looks healthy' : 'Possible issue detected';
  state.classList.toggle('attention', !best.healthy);
  document.querySelector('#result-condition').textContent = best.condition;
  document.querySelector('#result-crop').textContent = best.crop + ' leaf';
  document.querySelector('#result-confidence').textContent = best.confidence.toFixed(1) + '%';
  document.querySelector('#confidence-fill').style.width = best.confidence + '%';
  const alternatives = document.querySelector('#alternative-list');
  alternatives.replaceChildren();
  results.slice(1).forEach(item => {
    const row = document.createElement('div');
    row.className = 'alternative-item';
    const label = document.createElement('span');
    label.textContent = `${item.crop} · ${item.condition}`;
    const confidence = document.createElement('strong');
    confidence.textContent = item.confidence.toFixed(1) + '%';
    row.append(label, confidence);
    alternatives.append(row);
  });
  placeholder.hidden = true;
  result.hidden = false;
}

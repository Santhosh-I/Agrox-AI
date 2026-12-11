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

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!selectedFile) return showError('Choose a leaf photo to analyze.');
  message.hidden = true;
  button.disabled = true;
  button.firstChild.textContent = 'Analyzing... ';
  const payload = new FormData();
  payload.append('image', selectedFile);
  try {
    const response = await fetch('/predict', { method: 'POST', body: payload });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Analysis failed. Please try again.');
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

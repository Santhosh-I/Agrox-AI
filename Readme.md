# Agrox AI

A responsive Flask app for checking possible plant leaf diseases from a photo. It uses the PyTorch MobileNetV2 checkpoint in `model/plant_disease_model.pth`, class labels in `model/class_names.json`, and preprocessing settings in `model/model_config.json`.

## Features

- Drag-and-drop or browse for a JPG, PNG, or WebP leaf photo (up to 8 MB and 20 megapixels).
- Preview the original photo before scanning; the browser resizes a copy for upload.
- View the most likely condition, model confidence, and two alternative matches.
- Responsive interface for desktop, tablet, and mobile screens.
- Input validation and friendly error messages.

## Supported crops

The model has 38 classes across 14 crops: apple, blueberry, cherry, corn, grape, orange, peach, bell pepper, potato, raspberry, soybean, squash, strawberry, and tomato. Some crops only have a healthy or one disease class; the app cannot reliably diagnose conditions outside the trained classes.

## Run locally

Use Python 3.10 or newer with a PyTorch/torchvision version available for your platform. Python 3.10 was used to verify this project.

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Open <http://127.0.0.1:5000> in your browser. On macOS/Linux, activate with `source .venv/bin/activate` instead.

The first prediction loads the model into memory, so it may take longer than subsequent scans. A CPU is sufficient; the app loads the checkpoint on the CPU.

**Important:** Start the server from the activated `.venv`. If an older server is already running on port 5000, stop it first (Ctrl+C). Activating a virtual environment does not change a server that is already running.

If you see **"The model could not load"**, check the server traceback and confirm the interpreter and PyTorch versions:

```powershell
python -c "import sys, torch, torchvision; print(sys.executable, torch.__version__, torchvision.__version__)"
```

Install the versions in `requirements.txt` in `.venv` and restart the Flask process. The `.gitignore` intentionally excludes `.venv/`; it does not affect model loading. The older `.h5` model and `class_indices.txt` remain in `model/` for reference but are not used by this app.

## How prediction works

The app validates the uploaded image, corrects EXIF orientation, converts it to RGB, resizes it directly to **224 × 224**, converts pixels to a `[0, 1]` tensor, and normalizes with the mean `[0.485, 0.456, 0.406]` and standard deviation `[0.229, 0.224, 0.225]` from `model_config.json`. It runs the MobileNetV2 model in inference mode, applies softmax to the 38 logits, and returns the top three scores using the order in `class_names.json`.

The resize and normalization follow the supplied model configuration. Bilinear interpolation is used for resizing; the export does not specify an interpolation method.

Before upload, the browser scales a copy of the photo so its longest side is at most 1024 pixels and sends it as JPEG. The original remains in the preview. The server also decodes JPEGs at reduced resolution before the final 224 × 224 resize. Images above 20 megapixels are rejected with a clear error if sent directly to the API.

## Render deployment troubleshooting

If the browser shows an empty-response or HTTP 502/503/504 message, the upload did not receive a usable prediction. That is different from a disease classification error. Check the HTTP status in the browser Network tab and the service's Render logs at the same time. Look for `WORKER TIMEOUT`, `Out of memory`, or exit code `137` to distinguish a timeout from a memory-related worker crash. An empty response alone does **not** prove which happened.

A phone photo can be under the 8 MB and 20 MP limits but still use much more memory when decoded: a 16 MP RGB image is roughly 48 MB before additional image and model buffers. The smaller browser upload reduces this pressure. A Render `Instance ... restarted` event during a failed upload points to a process/instance interruption, but the accompanying logs are needed to tell whether it was memory exhaustion, a timeout, or another restart.

For a small Render instance, a single worker avoids loading the model multiple times. The included `gunicorn.conf.py` sets one worker and a 120-second request timeout. A suitable start command is:

```text
gunicorn app:app
```

If your Render start command explicitly sets `--workers` or `--timeout`, those command-line values take precedence. Render Free services can spin down when idle; allow time for them to wake and retry once. If failures continue, inspect the logs and instance memory usage. See [Render troubleshooting](https://render.com/docs/troubleshooting-deploys) and [Free service behavior](https://render.com/docs/free).

## API

`POST /predict` accepts multipart form data with an `image` file. It returns JSON:

```json
{
  "results": [
    { "crop": "Tomato", "condition": "Early blight", "healthy": false, "confidence": 92.4 }
  ]
}
```

Invalid images return a JSON `error` message with HTTP 400 or 413. Model failures return HTTP 503.

## Project layout

```text
app.py                  Flask app and inference
model/                  PyTorch weights, class names, and preprocessing config
templates/index.html    Web page
static/css/style.css    Responsive styling
static/js/app.js        Upload, preview, and result UI
requirements.txt        Python dependencies
```

## Important note

Agrox AI is an informational screening tool, not a confirmed diagnosis or treatment recommendation. Model confidence is not a guarantee of accuracy. Confirm important decisions with a qualified local plant expert.

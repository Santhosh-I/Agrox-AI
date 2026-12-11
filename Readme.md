# Agrox AI

A responsive Flask app for checking possible plant leaf diseases from a photo. It uses the PyTorch MobileNetV2 checkpoint in `model/plant_disease_model.pth`, class labels in `model/class_names.json`, and preprocessing settings in `model/model_config.json`.

## Features

- Drag-and-drop or browse for a JPG, PNG, or WebP leaf photo (up to 8 MB).
- Preview the photo before scanning.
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

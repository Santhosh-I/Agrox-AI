# Agrox AI

A responsive Flask app for checking possible plant leaf diseases from a photo. It uses the bundled Keras model in `model/plant_disease_model.h5` and its class mapping in `model/class_indices.txt`.

## Features

- Drag-and-drop or browse for a JPG, PNG, or WebP leaf photo (up to 8 MB).
- Preview the photo before scanning.
- View the most likely condition, model confidence, and two alternative matches.
- Responsive interface for desktop, tablet, and mobile screens.
- Input validation and friendly error messages.

## Supported crops

The model has 27 classes covering apple, corn, grape, bell pepper, potato, and tomato, including healthy leaves and several disease categories. It cannot reliably diagnose other crops or conditions outside those classes.

## Run locally

Use a supported Python version for your TensorFlow installation (Python 3.10–3.12 is a practical starting range).

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Open <http://127.0.0.1:5000> in your browser. On macOS/Linux, activate with `source .venv/bin/activate` instead.

The first prediction loads the model into memory, so it may take longer than subsequent scans. A CPU is sufficient, though TensorFlow installation and inference can take some time.

**Important:** Start the server from the activated `.venv`. If an older server is already running on port 5000, stop it first (Ctrl+C). Activating a virtual environment does not change a server that is already running.

If you see **"The model could not load"**, check the server traceback and confirm the interpreter and TensorFlow version:

```powershell
python -c "import sys, tensorflow as tf; print(sys.executable, tf.__version__)"
```

The bundled model uses newer Keras serialization (`InputLayer.batch_shape`). TensorFlow **2.13** cannot load it and raises `TypeError: Unrecognized keyword arguments: ['batch_shape']`. Install the versions in `requirements.txt` in `.venv` and restart the Flask process. The `.gitignore` intentionally excludes `.venv/`; it does not affect model loading.

## How prediction works

The app validates the uploaded image, corrects EXIF orientation, converts it to RGB, pads it to the model's **224 × 224** input, and applies MobileNetV2 `preprocess_input` (pixel range **-1 to 1**). It then maps the model's 27 softmax outputs to `class_indices.txt` and returns the top three scores.

**Preprocessing assumption:** The model architecture shows a MobileNetV2-style backbone, but the original training script is not included. Its exact training-time preprocessing cannot be verified from the saved model alone. If predictions look consistently wrong, confirm the original training pipeline and adjust preprocessing in `app.py` accordingly.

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
model/                  Bundled model and class mapping
templates/index.html    Web page
static/css/style.css    Responsive styling
static/js/app.js        Upload, preview, and result UI
requirements.txt        Python dependencies
```

## Important note

Agrox AI is an informational screening tool, not a confirmed diagnosis or treatment recommendation. Model confidence is not a guarantee of accuracy. Confirm important decisions with a qualified local plant expert.

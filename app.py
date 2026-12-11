"""Flask interface for the bundled plant disease classifier."""

import ast
from functools import lru_cache
from pathlib import Path

import numpy as np
from flask import Flask, jsonify, render_template, request
from PIL import Image, ImageOps, UnidentifiedImageError
from tensorflow.keras.applications.mobilenet_v2 import preprocess_input
from tensorflow.keras.models import load_model


BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "model" / "plant_disease_model.h5"
LABELS_PATH = BASE_DIR / "model" / "class_indices.txt"
MAX_UPLOAD_BYTES = 8 * 1024 * 1024

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES


@lru_cache(maxsize=1)
def get_classifier():
    """Load and validate the model and class map once per process."""
    model = load_model(MODEL_PATH, compile=False)
    mapping = ast.literal_eval(LABELS_PATH.read_text(encoding="utf-8"))
    if not isinstance(mapping, dict) or not all(
        isinstance(label, str) and isinstance(index, int)
        for label, index in mapping.items()
    ):
        raise ValueError("Invalid class index file")

    labels = [None] * len(mapping)
    for label, index in mapping.items():
        if index < 0 or index >= len(labels) or labels[index] is not None:
            raise ValueError("Class indices must be unique and consecutive")
        labels[index] = label
    if any(label is None for label in labels):
        raise ValueError("Class indices must be unique and consecutive")
    if model.input_shape[1:] != (224, 224, 3):
        raise ValueError("Expected a 224x224 RGB model input")
    if model.output_shape[-1] != len(labels):
        raise ValueError("Model output count does not match class indices")
    return model, labels


def format_label(raw_label):
    crop, condition = raw_label.split("___", 1)
    crop = crop.replace("Corn_(maize)", "Corn").replace("Pepper,_bell", "Bell pepper")
    condition = condition.replace("_", " ").replace("(Black Measles)", "(black measles)")
    condition = " ".join(condition.split())
    return crop, "Healthy" if condition.lower() == "healthy" else condition


@app.get("/")
def index():
    return render_template("index.html")


@app.post("/predict")
def predict():
    upload = request.files.get("image")
    if upload is None or not upload.filename:
        return jsonify(error="Choose a leaf photo to analyze."), 400

    try:
        with Image.open(upload.stream) as source:
            source.verify()
        upload.stream.seek(0)
        with Image.open(upload.stream) as source:
            if source.format not in {"JPEG", "PNG", "WEBP"}:
                return jsonify(error="Use a JPG, PNG, or WebP image."), 400
            rgb = ImageOps.exif_transpose(source).convert("RGB")
            image = ImageOps.pad(rgb, (224, 224), method=Image.Resampling.BILINEAR, color=(245, 247, 240))
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        return jsonify(error="That file could not be read as an image. Try another photo."), 400

    try:
        model, labels = get_classifier()
    except Exception:
        app.logger.exception("Model could not load")
        return jsonify(error="The model could not load. Run the app with the project .venv and install requirements.txt, then restart the server."), 503

    try:
        pixels = np.asarray(image, dtype=np.float32)
        batch = preprocess_input(np.expand_dims(pixels, axis=0))
        scores = np.asarray(model.predict(batch, verbose=0)[0], dtype=np.float64)
        if scores.shape != (len(labels),) or not np.all(np.isfinite(scores)):
            raise ValueError("Unexpected model output")
    except Exception:
        app.logger.exception("Model inference failed")
        return jsonify(error="The model could not analyze this image. Check the server log for details."), 503

    top_indices = np.argsort(scores)[::-1][:3]
    results = []
    for index in top_indices:
        crop, condition = format_label(labels[index])
        results.append({
            "crop": crop,
            "condition": condition,
            "healthy": condition == "Healthy",
            "confidence": round(float(scores[index]) * 100, 1),
        })
    return jsonify(results=results)


@app.errorhandler(413)
def too_large(_error):
    return jsonify(error="Image is too large. Choose a photo under 8 MB."), 413


if __name__ == "__main__":
    app.run(debug=True)

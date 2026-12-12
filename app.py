"""Flask interface for the bundled plant disease classifier."""

import json
from functools import lru_cache
from pathlib import Path

import torch
from flask import Flask, jsonify, render_template, request
from PIL import Image, ImageOps, UnidentifiedImageError
from torchvision import transforms
from torchvision.models import mobilenet_v2
from torchvision.transforms import InterpolationMode


BASE_DIR = Path(__file__).resolve().parent
MODEL_DIR = BASE_DIR / "model"
CONFIG_PATH = MODEL_DIR / "model_config.json"
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES


@lru_cache(maxsize=1)
def get_classifier():
    """Load the checkpoint and its training-time preprocessing settings once."""
    torch.set_num_threads(1)
    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    if config.get("architecture") != "mobilenet_v2" or config.get("resize") != "direct_square":
        raise ValueError("Unsupported model architecture or resize mode")

    labels = json.loads((MODEL_DIR / config["class_names_file"]).read_text(encoding="utf-8"))
    if not isinstance(labels, list) or not labels or not all(isinstance(label, str) for label in labels):
        raise ValueError("Invalid class names file")
    if config["num_classes"] != len(labels):
        raise ValueError("Model class count does not match class names")

    size = config["image_size"]
    mean, std = config["mean"], config["std"]
    if not isinstance(size, int) or size <= 0 or len(mean) != 3 or len(std) != 3 or any(value <= 0 for value in std):
        raise ValueError("Invalid image preprocessing settings")

    model = mobilenet_v2(weights=None, num_classes=len(labels))
    checkpoint = torch.load(MODEL_DIR / config["weights_file"], map_location="cpu", weights_only=True)
    model.load_state_dict(checkpoint, strict=True)
    model.eval()
    preprocess = transforms.Compose([
        transforms.Resize((size, size), interpolation=InterpolationMode.BILINEAR),
        transforms.ToTensor(),
        transforms.Normalize(mean=mean, std=std),
    ])
    return model, labels, preprocess


def format_label(raw_label):
    crop, condition = raw_label.split("___", 1)
    crop = {"Corn_(maize)": "Corn", "Pepper,_bell": "Bell pepper"}.get(crop, crop.replace("_", " ").replace("(", " ("))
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
            if source.width * source.height > MAX_IMAGE_PIXELS:
                return jsonify(error="Photo resolution is too high. Please choose an image under 20 megapixels."), 413
            if source.format == "JPEG":
                source.draft("RGB", (1024, 1024))
            image = ImageOps.exif_transpose(source).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        return jsonify(error="That file could not be read as an image. Try another photo."), 400

    try:
        model, labels, preprocess = get_classifier()
    except Exception:
        app.logger.exception("Model could not load")
        return jsonify(error="The model could not load. Run the app with the project .venv and install requirements.txt, then restart the server."), 503

    try:
        batch = preprocess(image).unsqueeze(0)
        with torch.inference_mode():
            logits = model(batch)
            if logits.shape != (1, len(labels)) or not torch.isfinite(logits).all():
                raise ValueError("Unexpected model output")
            scores = torch.softmax(logits[0], dim=0)
            top_scores, top_indices = torch.topk(scores, k=min(3, len(labels)))
        if not torch.isfinite(scores).all():
            raise ValueError("Unexpected model output")
    except Exception:
        app.logger.exception("Model inference failed")
        return jsonify(error="The model could not analyze this image. Check the server log for details."), 503

    results = []
    for score, index in zip(top_scores.tolist(), top_indices.tolist()):
        crop, condition = format_label(labels[index])
        results.append({
            "crop": crop,
            "condition": condition,
            "healthy": condition == "Healthy",
            "confidence": round(score * 100, 1),
        })
    return jsonify(results=results)


@app.errorhandler(413)
def too_large(_error):
    return jsonify(error="Image is too large. Choose a photo under 8 MB."), 413


if __name__ == "__main__":
    app.run(debug=True)

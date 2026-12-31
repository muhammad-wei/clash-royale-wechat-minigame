#!/usr/bin/env python3
"""Generate the TapTap canonical Squire concept with Qwen-Image-2512-Lightning.

This is an offline, reproducible concept-generation tool. It never writes into
Cocos runtime resources and refuses to overwrite existing outputs by default.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# The base model and Lightning LoRA must already exist in the local HF cache.
# Do not silently attempt a large model download during a generation run.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

BASE_MODEL_ID = "Qwen/Qwen-Image-2512"
EXPECTED_LORA_SHA256 = (
    "de0d236e54ecf2c43b32447d13478c6eae0d361b1fed48c69675b084fa240d87"
)
LORA_FILENAME = "Qwen-Image-2512-Lightning-4steps-V1.0-bf16.safetensors"
DEFAULT_SEED = 20261225
DEFAULT_WIDTH = 1056
DEFAULT_HEIGHT = 1584
INFERENCE_STEPS = 4
TRUE_CFG_SCALE = 1.0

# This scheduler configuration is copied from the official LightX2V
# Diffusers inference implementation for the Qwen-Image-2512 Lightning LoRA.
LIGHTNING_SCHEDULER_CONFIG: dict[str, Any] = {
    "base_image_seq_len": 256,
    "base_shift": 1.0986122886681098,
    "invert_sigmas": False,
    "max_image_seq_len": 8192,
    "max_shift": 1.0986122886681098,
    "num_train_timesteps": 1000,
    "shift": 1.0,
    "shift_terminal": None,
    "stochastic_sampling": False,
    "time_shift_type": "exponential",
    "use_beta_sigmas": False,
    "use_dynamic_shifting": True,
    "use_exponential_sigmas": False,
    "use_karras_sigmas": False,
}

NEGATIVE_PROMPT = (
    "低分辨率，低画质，肢体畸形，手指畸形，画面过饱和，蜡像感，"
    "人脸无细节，过度光滑，画面具有AI感。构图混乱。文字模糊，扭曲。"
)


def repository_root() -> Path:
    return Path(__file__).resolve().parents[2]


def resolve_repo_path(value: str | Path, root: Path) -> Path:
    path = Path(value).expanduser()
    return path.resolve() if path.is_absolute() else (root / path).resolve()


def resolve_base_model(requested: str | None) -> Path:
    if requested:
        return Path(requested).expanduser().resolve()

    from huggingface_hub import snapshot_download

    return Path(
        snapshot_download(
            repo_id=BASE_MODEL_ID,
            repo_type="model",
            local_files_only=True,
        )
    ).resolve()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_model_files(base_model: Path) -> tuple[int, int]:
    required = (
        "model_index.json",
        "transformer/config.json",
        "text_encoder/config.json",
        "vae/config.json",
        "scheduler/scheduler_config.json",
    )
    missing = [name for name in required if not (base_model / name).is_file()]
    if missing:
        raise FileNotFoundError(
            "The local Qwen base-model snapshot is incomplete. Missing: "
            + ", ".join(missing)
        )

    with (base_model / "model_index.json").open(encoding="utf-8") as stream:
        model_index = json.load(stream)
    if model_index.get("_class_name") != "QwenImagePipeline":
        raise ValueError(
            "Unexpected model_index pipeline class: "
            f"{model_index.get('_class_name')!r}"
        )

    transformer_shards = sorted(
        (base_model / "transformer").glob(
            "diffusion_pytorch_model-*-of-*.safetensors"
        )
    )
    text_encoder_shards = sorted(
        (base_model / "text_encoder").glob("model-*.safetensors")
    )
    if len(transformer_shards) != 9:
        raise FileNotFoundError(
            f"Expected 9 transformer shards; found {len(transformer_shards)}."
        )
    if len(text_encoder_shards) != 4:
        raise FileNotFoundError(
            f"Expected 4 text-encoder shards; found {len(text_encoder_shards)}."
        )

    broken = [
        str(path)
        for path in transformer_shards + text_encoder_shards
        if not path.is_file() or path.stat().st_size < 1024 * 1024
    ]
    if broken:
        raise FileNotFoundError(
            "Missing, dangling, or implausibly small model shard(s): "
            + ", ".join(broken)
        )

    vae_weights = base_model / "vae" / "diffusion_pytorch_model.safetensors"
    if not vae_weights.is_file() or vae_weights.stat().st_size < 1024 * 1024:
        raise FileNotFoundError(f"VAE weights are missing or invalid: {vae_weights}")

    return len(transformer_shards), len(text_encoder_shards)


def preflight(args: argparse.Namespace) -> tuple[Path, Path, Path, str]:
    root = repository_root()
    prompt_path = resolve_repo_path(args.prompt_file, root)
    output_path = resolve_repo_path(args.output, root)
    metadata_path = output_path.with_suffix(".meta.md")
    lora_path = Path(args.lora).expanduser().resolve()

    if not prompt_path.is_file():
        raise FileNotFoundError(f"Prompt file not found: {prompt_path}")
    prompt = prompt_path.read_text(encoding="utf-8").strip()
    if not prompt:
        raise ValueError(f"Prompt file is empty: {prompt_path}")

    if not lora_path.is_file():
        raise FileNotFoundError(f"Lightning LoRA not found: {lora_path}")
    lora_hash = sha256_file(lora_path)
    if lora_hash != EXPECTED_LORA_SHA256:
        raise ValueError(
            "Lightning LoRA SHA256 mismatch. "
            f"Expected {EXPECTED_LORA_SHA256}; got {lora_hash}."
        )

    if not args.force and (output_path.exists() or metadata_path.exists()):
        raise FileExistsError(
            f"Refusing to overwrite an existing concept or metadata file: "
            f"{output_path}. Choose another --output path or pass --force "
            "after reviewing the existing files."
        )

    base_model = resolve_base_model(args.base_model)
    transformer_count, text_encoder_count = verify_model_files(base_model)

    import torch
    import diffusers
    import transformers
    from PIL import Image
    from diffusers import DiffusionPipeline, FlowMatchEulerDiscreteScheduler
    from diffusers.models import QwenImageTransformer2DModel

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is unavailable; refusing an accidental CPU run.")
    if not torch.cuda.is_bf16_supported():
        raise RuntimeError("The active CUDA device does not report BF16 support.")

    print("Preflight: PASS")
    print(f"Repository: {root}")
    print(f"Base model: {base_model}")
    print(f"Transformer shards: {transformer_count}/9")
    print(f"Text-encoder shards: {text_encoder_count}/4")
    print(f"Lightning LoRA: {lora_path}")
    print(f"Lightning SHA256: {lora_hash}")
    print(f"Prompt: {prompt_path}")
    print(f"Output: {output_path}")
    print(f"Resolution: {args.width}x{args.height}")
    print(f"Seed: {args.seed}")
    print(f"PyTorch: {torch.__version__}")
    print(f"Diffusers: {diffusers.__version__}")
    print(f"Transformers: {transformers.__version__}")
    print(f"GPU: {torch.cuda.get_device_name(0)}")
    print(
        "CUDA memory (GiB): "
        f"{torch.cuda.get_device_properties(0).total_memory / 1024**3:.2f}"
    )
    # Keep the imports explicit in preflight: incompatible installs fail early,
    # before the 20B model begins loading.
    _ = (Image, DiffusionPipeline, FlowMatchEulerDiscreteScheduler,
         QwenImageTransformer2DModel)
    return base_model, prompt_path, output_path, lora_hash


def generate(
    args: argparse.Namespace,
    base_model: Path,
    prompt_path: Path,
    output_path: Path,
    lora_hash: str,
) -> None:
    import torch
    from PIL import Image
    from diffusers import DiffusionPipeline, FlowMatchEulerDiscreteScheduler
    from diffusers.models import QwenImageTransformer2DModel

    dtype = torch.bfloat16
    device = "cuda"
    prompt = prompt_path.read_text(encoding="utf-8").strip()

    print("\n[1/4] Loading Qwen-Image-2512 transformer...")
    transformer = QwenImageTransformer2DModel.from_pretrained(
        str(base_model),
        subfolder="transformer",
        torch_dtype=dtype,
        local_files_only=True,
    )

    print("[2/4] Preparing official Lightning scheduler...")
    scheduler = FlowMatchEulerDiscreteScheduler.from_config(
        LIGHTNING_SCHEDULER_CONFIG
    )

    print("[3/4] Loading pipeline and Lightning LoRA...")
    pipe = DiffusionPipeline.from_pretrained(
        str(base_model),
        transformer=transformer,
        scheduler=scheduler,
        torch_dtype=dtype,
        local_files_only=True,
    )
    pipe.load_lora_weights(str(args.lora))
    pipe.to(device)
    pipe.set_progress_bar_config(disable=False)

    torch.cuda.reset_peak_memory_stats()
    generator = torch.Generator(device=device).manual_seed(args.seed)

    print("[4/4] Generating one canonical Squire concept...")
    result = pipe(
        prompt=prompt + ", Ultra HD, 4K, cinematic composition.",
        negative_prompt=NEGATIVE_PROMPT,
        width=args.width,
        height=args.height,
        num_inference_steps=INFERENCE_STEPS,
        true_cfg_scale=TRUE_CFG_SCALE,
        generator=generator,
    )
    image = result.images[0]

    if image.size != (args.width, args.height):
        raise RuntimeError(
            f"Unexpected output dimensions {image.size}; "
            f"expected {(args.width, args.height)}."
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(output_path, format="PNG")

    with Image.open(output_path) as check:
        check.verify()
    with Image.open(output_path) as check:
        actual_size = check.size
        actual_mode = check.mode

    torch.cuda.synchronize()
    peak_memory_gib = torch.cuda.max_memory_allocated() / 1024**3
    output_hash = sha256_file(output_path)
    metadata_path = output_path.with_suffix(".meta.md")
    created_at = datetime.now(timezone.utc).isoformat()

    metadata = f"""# TapTap Canonical Squire Concept

- Status: AI-generated concept candidate; not a production runtime sprite.
- Generated at (UTC): {created_at}
- Base model: {BASE_MODEL_ID}
- Local snapshot: {base_model}
- Lightning LoRA: {LORA_FILENAME}
- Lightning LoRA SHA256: {lora_hash}
- Official Lightning inference: {INFERENCE_STEPS} steps, true CFG {TRUE_CFG_SCALE}
- Scheduler: FlowMatchEulerDiscreteScheduler with LightX2V distilled shift configuration
- Seed: {args.seed}
- Resolution: {actual_size[0]}x{actual_size[1]}
- Image mode: {actual_mode}
- Peak CUDA allocated memory: {peak_memory_gib:.2f} GiB
- Prompt file: {prompt_path.name}
- PNG SHA256: {output_hash}

## Production status

Concept candidate only. Requires visual review at full resolution and at
approximately 50x58 pixels, approval of silhouette and equipment, manual
cleanup/layer separation, RGB material-mask authoring, and one shared 2D rig.
Do not copy this file into Cocos runtime resources before the proof gate passes.
"""
    metadata_path.write_text(metadata, encoding="utf-8")

    print("\nGeneration complete.")
    print(f"Image: {output_path}")
    print(f"Dimensions: {actual_size[0]}x{actual_size[1]}")
    print(f"Mode: {actual_mode}")
    print(f"PNG SHA256: {output_hash}")
    print(f"Peak CUDA allocated memory: {peak_memory_gib:.2f} GiB")
    print(f"Metadata: {metadata_path}")
    print("\nThe generated concept remains in art-source staging.")


def parse_args() -> argparse.Namespace:
    root = repository_root()
    default_prompt = root / "tools/art/prompts/taptap_squire_canonical_v001.txt"
    default_output = (
        "art-source/taptap/characters/squire/concept/"
        "squire-canonical-v001.png"
    )
    default_lora = (
        Path.home()
        / "Models/Qwen-Image-2512"
        / LORA_FILENAME
    )

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base-model",
        help="Optional local Qwen-Image-2512 snapshot directory. "
             "Defaults to the local Hugging Face cache; network is disabled.",
    )
    parser.add_argument(
        "--lora",
        default=str(default_lora),
        help="Local verified Lightning LoRA file.",
    )
    parser.add_argument(
        "--prompt-file",
        default=str(default_prompt),
        help="Prompt text file (absolute path or repository-relative path).",
    )
    parser.add_argument(
        "--output",
        default=default_output,
        help="Output PNG path (absolute or repository-relative).",
    )
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--width", type=int, default=DEFAULT_WIDTH)
    parser.add_argument("--height", type=int, default=DEFAULT_HEIGHT)
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Validate local models, LoRA, CUDA and Python imports without generation.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Allow overwriting an existing output and metadata file.",
    )
    args = parser.parse_args()

    if args.width <= 0 or args.height <= 0:
        parser.error("--width and --height must be positive integers.")
    if args.width % 16 or args.height % 16:
        parser.error("Qwen image dimensions must be multiples of 16.")
    return args


def main() -> int:
    args = parse_args()
    base_model, prompt_path, output_path, lora_hash = preflight(args)
    if args.check_only:
        print("\nCheck-only requested; the model was not loaded and no image was generated.")
        return 0
    generate(args, base_model, prompt_path, output_path, lora_hash)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"\nERROR: {type(exc).__name__}: {exc}", file=sys.stderr)
        raise

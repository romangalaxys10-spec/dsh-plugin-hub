# laya-router

Local **MLX** typed-decision tools. No cloud, no text generation. Apple silicon.

## Tools

- **laya_choose** — pick 1 of 2-20 labels. Returns choice, confidence, probabilities.
- **laya_score** — rate on an ordered scale of 2-20 labels.
- **laya_bool** — yes/no. Returns probability_true, verdict, confidence.
- **laya_decide** — batch 1-20 typed questions about one text.
- **triage_ticket** — one-shot support-ticket triage (department + urgency + severity + security).

## Config

- python: ~/.venvs/laya-mlx/bin/python
- cliPath: ~/.dsh/laya-router/laya_cli.py
- model: aac6fef/laya-mlx

## Requirements

- Apple silicon (MLX).
- Python venv with laya-mlx at ~/.venvs/laya-mlx
- CLI at ~/.dsh/laya-router/laya_cli.py (thin wrapper; not in this hub)

## Install

Copy laya-router.mjs to ~/.dsh/profiles/web/plugins/ and add the block from sample/cordis.patch.example.yml. Restart DSH.

## QA

- Syntax OK
- Exports name / apply / Config
- Runtime: laya_cli returned probability_true 0.837, latency_ms 1147 on "The sky is blue."

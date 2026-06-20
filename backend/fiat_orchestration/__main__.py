"""`python -m fiat_orchestration` -> run the happy-path simulation."""
import sys

from .simulate import run

if __name__ == "__main__":
    provider = sys.argv[1] if len(sys.argv) > 1 else "amina"
    run(provider)

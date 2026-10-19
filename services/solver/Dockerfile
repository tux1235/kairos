# services/solver for a container host (#367, SSD §6.5). Built from the repository root, since
# the service reads packages/contracts/solver.schema.json at run time (app/contract.py):
# docker build -f services/solver/Dockerfile .
FROM python:3.12-slim
WORKDIR /repo/services/solver

COPY packages/contracts/solver.schema.json /repo/packages/contracts/solver.schema.json
COPY services/solver/pyproject.toml ./
COPY services/solver/app app
# The NFR-4 fixtures and benchmarks/measure.py, so timing can be measured on the host itself (#723).
COPY services/solver/benchmarks benchmarks

# Editable, as `pnpm solver:setup` installs it: the code stays where contract.py can find the
# repository root above it.
RUN pip install --no-cache-dir -e .

# The host routes to the container, so listen beyond loopback. The host sets PORT.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]

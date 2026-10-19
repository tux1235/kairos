"""The solver HTTP surface (SSD §6.5).

    POST /solve          → { job_id }        (enqueue; returns immediately)
    GET  /solve/{job_id} → { status, progress, solutions[], explanation }
    POST /validate       → { feasible, conflicts[] }   (fast, synchronous)

P0 keeps completed jobs in a process-local dict. The Postgres-backed queue and real async
execution are Dev B's P4 work; this shape exists now so the API can be written against it.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .contract import SERVICE_VERSION, contract_version, solver_version
from .solve import solve
from .validate import validate

app = FastAPI(title="Kairos solver", version=SERVICE_VERSION)

# Each job's timings (#723) go to stdout, where the host keeps logs. Uvicorn configures only its
# own loggers, so without this the line would be dropped.
_solve_log = logging.getLogger("kairos.solver")
_solve_log.setLevel(logging.INFO)
_solve_log.addHandler(logging.StreamHandler())

_jobs: dict[str, dict] = {}


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "solver",
        "version": SERVICE_VERSION,
        "contract_version": contract_version(),
    }


@app.post("/validate")
async def post_validate(request: Request) -> JSONResponse:
    result = validate(await request.json())
    # 200 either way: an infeasible-but-well-formed request is a successful validation.
    return JSONResponse(result)


@app.post("/solve", status_code=202)
async def post_solve(request: Request) -> JSONResponse:
    result = solve(await request.json())
    _jobs[result["job_id"]] = result
    return JSONResponse(
        {"job_id": result["job_id"], "solver_version": result["solver_version"]},
        status_code=202,
    )


@app.get("/solve/{job_id}")
async def get_solve(job_id: str) -> JSONResponse:
    job = _jobs.get(job_id)
    if job is None:
        return JSONResponse(
            {
                "job_id": job_id,
                "status": "failed",
                "progress": 0.0,
                "solver_version": solver_version(),
                "solutions": [],
                "error": "Unknown job id",
            },
            status_code=404,
        )
    return JSONResponse(job)

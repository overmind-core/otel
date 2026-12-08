# Overmind

OTLP collector and UI for traces, metrics, and logs.

```sh
make rust   # http://127.0.0.1:4318
make ui     # http://127.0.0.1:5173
```

Accepts OTLP/HTTP `POST /v1/traces`, `/v1/metrics`, and `/v1/logs` (protobuf or JSON). Send `X-Project-Id` to pick a project. Auth is off by default; with no project header, ingest goes to the default project.

`DATA_DIR` defaults to `.` (`controlplane.sqlite` is stored there). `AUTH_REQUIRED` defaults off. `OTEL_LISTEN_ADDR` defaults to `0.0.0.0:4318`.

Attribute names: [tracing.md](tracing.md).

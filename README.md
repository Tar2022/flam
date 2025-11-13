# queuectl

`queuectl` is a lightweight Node.js CLI for managing background jobs backed by SQLite. It provides a simple way to enqueue work, run one or more workers, and inspect job state without running an external service.

## Features

- SQLite-backed persistent storage using `better-sqlite3`
- Multiple concurrent worker loops with graceful shutdown
- Automatic retries with configurable exponential backoff (`delay = base^attempt`)
- Dead Letter Queue support for permanently failed jobs
- CLI built with `commander` providing enqueue, worker, status, list, DLQ, and config commands
- Extensible job processors with optional user-defined handlers

## Installation

1. Clone or copy this repository.
2. Install dependencies:

   ```bash
   npm install
   ```

   > **Note:** `better-sqlite3` requires native build tooling.
   > - Ensure Python 3.6+ is available (`py -3 --list` on Windows).
   > - Install the required build tools (`windows-build-tools` or Visual Studio Build Tools).
   > - If Python is in a non-standard location, point npm to it:
   >
   >   ```bash
   >   npm config set python "C:\\Path\\To\\python.exe"
   >   npm install
   >   ```

3. Link the CLI (optional):

   ```bash
   npm link
   ```

## Usage

The CLI installs a `queuectl` executable. Run `queuectl --help` to see available options.

### Enqueue a job

```bash
queuectl enqueue log --payload "{\"message\":\"Hello from queuectl\"}"
```

### Start a worker

```bash
queuectl worker start --concurrency 4
```

Press `Ctrl+C` to stop; the worker requests a graceful shutdown and releases in-flight jobs.

### List jobs

```bash
queuectl list --status pending --limit 10
queuectl list --status all --with-payload
```

### View queue status

```bash
queuectl status
```

### Dead Letter Queue

```bash
queuectl dlq list
queuectl dlq retry 42 --max-attempts 10
```

### Worker management

```bash
queuectl worker list
queuectl worker stop <workerId>
```

### Configuration

Configuration lives at `%USERPROFILE%\\.queuectl\\config.json` (or `$HOME/.queuectl/config.json`).

```bash
queuectl config show
queuectl config set backoffBase 3
queuectl config set retryLimit 8
queuectl config reset
```

## Custom processors

By default, two processors are available:

- `log` — logs the payload `message`
- `sleep` — waits for `payload.ms` milliseconds

To add custom processors, create a `queuectl.processors.js` file in the working directory that exports an object mapping job types to handler functions:

```js
module.exports = {
  email: async (payload) => {
    // send an email using payload.to/payload.subject/...
  },
  report: async (payload, context) => {
    console.log(`Generating report ${payload.name} as worker ${context.workerId}`);
  },
};
```

When the worker starts, it merges these handlers with the defaults.

## Development scripts

- `npm start` — run the CLI directly
- `npm run worker` — convenience shortcut for `queuectl worker start`

## License

MIT



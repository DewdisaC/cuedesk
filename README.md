# CueDesk

CueDesk is a portfolio demo of an automated desk assistant. It reads a short request and runs a local playbook: hold a meeting, draft a status reply, queue a login reset, send an invoice copy, or create a task. Refunds, complaints, and anything with no matching playbook stay for a person.

The requests are sample messages. CueDesk does not call a remote AI model, does not send email, and does not store passwords.

## Run

```bash
npm start
```

Open http://localhost:4176

## API

- `GET /api/health`
- `POST /api/runs` with `{ "text": "Can we meet Friday about the launch?" }`

The page also works as a static site. If the API is offline, the same playbooks run in the browser.

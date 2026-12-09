# Nexus AI — OpenAI-style website

A static, dependency-free website with:

- **`index.html`** — an OpenAI-style marketing landing page (hero, product cards, research, stats, code sample, footer)
- **`chat.html`** — a ChatGPT-style chat app: conversation sidebar, markdown rendering, streaming responses, model picker

The chat app connects to **any OpenAI-compatible API** (OpenAI, Azure, Groq, Ollama, LM Studio, vLLM…). Configure base URL, API key, and model in ⚙️ Settings — credentials are stored only in your browser's local storage and are never sent anywhere except the endpoint you choose.

## Run locally

Any static file server works:

```bash
python3 -m http.server 8000
# open http://localhost:8000            (landing page)
# open http://localhost:8000/chat.html  (chat app)
```

## Deploy

It's fully static — deploy to Vercel, Netlify, GitHub Pages, or Cloudflare Pages with zero build step.

## Structure

```
index.html        Landing page
chat.html         Chat app page
css/styles.css    Shared styles (landing + tokens)
css/chat.css      Chat app styles
js/main.js        Landing page behavior (mobile nav)
js/chat.js        Chat app: conversations, settings, streaming client
```

import { app } from '../../backend/src/app.js';

export async function onRequest(context) {
  const { request, env } = context;

  // Create a fake Express-style request object and attach D1
  // We use a simple adapter approach
  return handleWithExpress(request, env);
}

async function handleWithExpress(request, env) {
  // Very light adapter so Express can run on Cloudflare
  const url = new URL(request.url);

  // Build a minimal Express-compatible request
  const req = {
    method: request.method,
    url: url.pathname + url.search,
    path: url.pathname,
    headers: Object.fromEntries(request.headers),
    get(name) {
      return request.headers.get(name);
    },
    body: null,
    db: env.DB, // ← This is the important line (D1 binding)
  };

  // Read JSON body if present
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    try {
      req.body = await request.json();
    } catch {
      req.body = {};
    }
  }

  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      body: null,

      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(key, value) {
        this.headers[key] = value;
        return this;
      },
      json(data) {
        this.body = JSON.stringify(data);
        this.headers['Content-Type'] = 'application/json';
        resolve(
          new Response(this.body, {
            status: this.statusCode,
            headers: this.headers,
          })
        );
      },
      send(data) {
        this.body = data;
        resolve(
          new Response(this.body, {
            status: this.statusCode,
            headers: this.headers,
          })
        );
      },
      end(data) {
        this.body = data || '';
        resolve(
          new Response(this.body, {
            status: this.statusCode,
            headers: this.headers,
          })
        );
      },
    };

    // Call the Express app
    app(req, res, (err) => {
      if (err) {
        resolve(
          new Response(JSON.stringify({ error: 'Internal server error' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          })
        );
      }
    });
  });
}

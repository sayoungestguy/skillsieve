# Self-hosting on a home PC (WSL2) with a Cloudflare Tunnel

Run the full stack on your own Windows PC and give it a public HTTPS address,
such as `https://skillsieve.example.com`, **without opening any ports on your
router** and without a port number in the URL.

## How it works

```
Visitor ──HTTPS──▶ Cloudflare edge ◀──outbound tunnel── cloudflared (WSL) ──▶ 127.0.0.1:8089 ──▶ k3d / Traefik ──▶ pods
```

- `cloudflared` runs in WSL and opens an **outbound** connection to Cloudflare.
  Nothing on the internet connects in to your network, so the router keeps every
  port closed and your home IP stays hidden.
- The k3d port is bound to `127.0.0.1` only, so other devices on your LAN can't
  reach it either. The tunnel is the only way in.
- Cloudflare handles HTTPS on port 443, so visitors' URLs carry no port.

| | Router port forwarding | Cloudflare Tunnel |
|---|---|---|
| Ports open on the router | 80/443 | none |
| Home IP visible to visitors | yes | no |
| Port in the URL | unless you forward 443 | never |
| HTTPS certificate | you run cert-manager | automatic |
| Filtering of attacks and floods | none | Cloudflare's, before traffic reaches you |

**Cost:** the tunnel and Cloudflare's Free plan cost $0. The tunnel needs a
domain that uses Cloudflare DNS, and buying a domain is the only cost (about
$10/year). Free alternatives without a domain are listed under
[No domain?](#no-domain).

## 1. Prerequisites

- Windows 10/11 with WSL2 (Ubuntu) and Docker. Set up the stack first with
  [deploy/local/README.md](../deploy/local/README.md).
- A domain added to a free Cloudflare account, with its nameservers pointed at
  Cloudflare.
- systemd turned on in WSL, so `cloudflared` starts as a service. Put this in
  `/etc/wsl.conf`, then run `wsl --shutdown` from Windows:

  ```ini
  [boot]
  systemd=true
  ```

## 2. Start the app on localhost only

Changing `BIND` only takes effect when the cluster is created, so delete an
existing cluster first. Your data is safe: it lives in the docker compose
Postgres, not in the cluster.

```bash
k3d cluster delete skillsieve
```
```bash
BIND=127.0.0.1 PUBLIC_URL=https://skillsieve.example.com deploy/local/k3d-up.sh
```

Add `ASYNC=true`, `OBSERVABILITY=true`, `KEYCLOAK=true` or `TAILOR=true` as usual.
`PUBLIC_URL` does the following:

| Setting | Value |
|---|---|
| `APP_URL` (Keycloak issuer, sign-in callback and logout URLs) | `PUBLIC_URL` |
| Grafana root URL | `PUBLIC_URL/grafana/` |
| `COOKIE_SECURE` | `true` (visitors use HTTPS; browsers also accept `Secure` cookies on `http://localhost`) |
| Traefik forwarded headers | trusted from private networks, so core-api sees each visitor's real IP for the login rate limit |

Trusting forwarded headers is only safe because nothing but this PC can reach
the port. The script warns if `PUBLIC_URL` is set without `BIND=127.0.0.1`.

Undo any LAN access you set up before: remove `netsh interface portproxy`
rules for 8089 and the "SkillSieve 8089" Windows Firewall rule.

```powershell
netsh interface portproxy delete v4tov4 listenport=8089 listenaddress=0.0.0.0
Remove-NetFirewallRule -DisplayName "SkillSieve 8089"
```

## 3. Create the tunnel (in WSL)

Install `cloudflared` from Cloudflare's apt repository by following
[Cloudflare's install guide](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/).
Then:

```bash
cloudflared tunnel login
```
```bash
cloudflared tunnel create skillsieve
```
```bash
cloudflared tunnel route dns skillsieve skillsieve.example.com
```

Write `~/.cloudflared/config.yml`. `create` printed the tunnel ID and the path
of the credentials file:

```yaml
tunnel: skillsieve
credentials-file: /home/<you>/.cloudflared/<tunnel-id>.json
ingress:
  - hostname: skillsieve.example.com
    service: http://localhost:8089
  - service: http_status:404
```

Try it in the foreground, then install it as a service:

```bash
cloudflared tunnel run skillsieve
```
```bash
sudo cloudflared --config ~/.cloudflared/config.yml service install && sudo systemctl enable --now cloudflared
```

The credentials file is a secret: never commit it (it lives in your home
folder, outside the repo).

## 4. Protect the admin pages

In the Cloudflare dashboard, go to **Zero Trust → Access → Applications** and
add a self-hosted application (free for up to 50 users) for these paths:

- `skillsieve.example.com/grafana`
- `skillsieve.example.com/auth/admin`

Use a policy that allows only your email (one-time PIN). Visitors still see the
app and the Keycloak sign-in page, but the admin consoles ask for your email
first.

## 5. Keep the PC and network safe

- **Isolate the PC (strongly recommended).** If your router supports it, put the
  PC on a guest network or its own VLAN. Then even a compromised app can't reach
  your other devices.
- Use long, unique passwords for the owner account, the Keycloak admin and
  Grafana (`deploy/local/.owner-credentials`), and keep that file private.
- Keep Windows, WSL (`sudo apt upgrade`), Docker and `cloudflared` updated. Get
  app updates by pulling `main` and re-running the script.
- The login rate limit (5 attempts a minute per IP) and Keycloak's brute-force
  protection stay on.
- Optional: turn on Cloudflare's **Bot Fight Mode** and a rate-limiting rule on
  `/api/auth/*` in the dashboard.

## 6. Check it

- `https://skillsieve.example.com` loads with a valid certificate and no port.
- From another device on your Wi-Fi, `http://<pc-ip>:8089` does **not** load.
- An [online port checker](https://www.yougetsignal.com/tools/open-ports/) shows
  8089, 80 and 443 closed on your public IP.
- Signing in works, and the `ss_token` cookie is marked `Secure`.
- With Keycloak on, "Sign in with Keycloak" goes to
  `https://skillsieve.example.com/auth/...` and comes back signed in.

## Limits

- The site is only up while the PC is on and WSL is running. WSL stops when
  idle unless a service keeps it alive; the `cloudflared` service usually does,
  and you can turn off sleep in Windows power settings.
- Your home upload speed limits how fast pages load.
- Resume suggestions (Ollama) use a lot of CPU while they run.

## No domain?

- **Quick tunnel:** `cloudflared tunnel --url http://localhost:8089` gives a
  random `https://<words>.trycloudflare.com` URL that changes on every restart.
  Good for a quick test. Re-run the script with `PUBLIC_URL` set to that URL,
  or Keycloak sign-in won't work.
- **Tailscale Funnel:** a stable `https://<machine>.<tailnet>.ts.net` URL on
  Tailscale's free plan, also outbound-only:
  `tailscale funnel --bg 8089`. Use that URL as `PUBLIC_URL`.

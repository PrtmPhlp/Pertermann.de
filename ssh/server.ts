/**
 * `ssh ssh.pertermann.de`: the site and the resume in a terminal.
 *
 *   ssh <host>                 business card, anyone, no password
 *   ssh <code>@<host>          resume behind a personal link code
 *   ssh <code>@<host> pdf > resume.pdf
 *   ssh <host> links|stats …   owner only, recognised by SSH public key
 *
 * Nothing here gives shell access: there is no shell, no file transfer and no
 * forwarding. Every session only ever runs the code in this file.
 *
 * Run with `bun run ssh`. Shares RESUME_DATA_DIR with the web app.
 */
import { OWNER_COMMANDS, runOwnerCommand } from '../lib/resume/admin';
import { renderResumePdf } from '../lib/resume/pdf';
import { getResumeMarkdown } from '../lib/resume/source';
import {
  DATA_DIR,
  PASSWORD_LINK,
  hashAddress,
  recordEvent,
  resolveToken,
} from '../lib/resume/store';
import {
  type Rendered,
  SSH_HOST,
  card,
  printable,
  renderMarkdown,
  resumeFooter,
  style,
} from '../lib/resume/text';
import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ssh2, { type ServerChannel } from 'ssh2';

const { Server, utils } = ssh2;

const PORT = Number(process.env.SSH_PORT ?? 2222);
const BIND =
  process.env.SSH_BIND ??
  (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const MAX_CONNECTIONS = 60;
const MAX_PER_ADDRESS = 6;
const IDLE_MS = 5 * 60_000;
const MAX_SESSION_MS = 30 * 60_000;
const MAX_CODE_TRIES = 5;

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

function hostKey(): string {
  const file = path.join(DATA_DIR, 'ssh_host_ed25519_key');
  if (!existsSync(file)) {
    mkdirSync(DATA_DIR, { mode: 0o700, recursive: true });
    writeFileSync(file, utils.generateKeyPairSync('ed25519').private, {
      mode: 0o600,
    });
    console.log(`ssh: generated host key ${file}`);
  }
  return readFileSync(file, 'utf8');
}

/** Owner keys: authorized_keys lines in RESUME_OWNER_KEYS or <data>/owner_keys. */
function ownerKeys(): Buffer[] {
  let lines = process.env.RESUME_OWNER_KEYS ?? '';
  try {
    lines += `\n${readFileSync(path.join(DATA_DIR, 'owner_keys'), 'utf8')}`;
  } catch {
    // no file: fine
  }
  return lines
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .flatMap((line) => {
      const parsed = utils.parseKey(line);
      return parsed instanceof Error ? [] : [parsed.getPublicSSH()];
    });
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

async function posts(): Promise<{ slug: string; title: string }[]> {
  try {
    // Written by `next dev` / `next build`; absent before the first build.
    const generated =
      await import('../.content-collections/generated/index.js');
    return [...generated.allWritings]
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .map(({ slug, title }) => ({ slug, title }));
  } catch {
    return [];
  }
}

function passwordMatches(candidate: string): boolean {
  const expected = process.env.RESUME_PASSWORD;
  if (!expected) return false;
  const a = createHash('sha256').update(candidate).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** A link code or the shared password, turned into the link it stands for. */
function resolveCode(code: string): string | undefined {
  const link = resolveToken(code.trim().toLowerCase());
  if (link) return link.token;
  return passwordMatches(code) ? PASSWORD_LINK : undefined;
}

// ---------------------------------------------------------------------------
// Interactive session
// ---------------------------------------------------------------------------

type Context = {
  address: string;
  /** Link the SSH user name stood for, if any. */
  link?: string;
  owner: boolean;
};

class Screen {
  private cols = 80;
  private rows = 24;
  private view: 'home' | 'code' | 'resume' = 'home';
  private home: string[] = [];
  private resume: Rendered = { lines: [], sections: [] };
  private top = 0;
  private deepest = 0;
  private openedAt = 0;
  private link: string | undefined;
  private input = '';
  private tries = 0;
  private message = '';
  private closed = false;

  constructor(
    private readonly stream: ServerChannel,
    private readonly context: Context,
    size: { cols: number; rows: number },
  ) {
    this.resize(size.cols, size.rows, false);
    this.link = context.link;
  }

  async start() {
    this.stream.write('\u001B[?1049h\u001B[?25l'); // alternate screen, no cursor
    this.home = card(await posts());
    this.stream.on('data', (data: Buffer) => this.key(data.toString('utf8')));
    if (this.link) await this.openResume();
    else this.draw();
  }

  resize(cols: number, rows: number, redraw = true) {
    this.cols = Math.max(20, Math.min(cols || 80, 300));
    this.rows = Math.max(6, Math.min(rows || 24, 200));
    if (redraw && !this.closed) {
      if (this.view === 'resume') void this.layoutResume();
      else this.draw();
    }
  }

  private get pageHeight() {
    return this.rows - 2;
  }

  private async layoutResume() {
    try {
      this.resume = renderMarkdown(await getResumeMarkdown(), this.cols - 4);
      this.resume.lines.push(...resumeFooter(this.link ?? ''));
    } catch {
      this.resume = {
        lines: ['The resume is unavailable right now.'],
        sections: [],
      };
    }
    this.scroll(0);
  }

  private async openResume() {
    this.view = 'resume';
    this.top = 0;
    this.deepest = 0;
    this.openedAt = Date.now();
    recordEvent({
      ip: hashAddress(this.context.address),
      link: this.link ?? PASSWORD_LINK,
      sid: `ssh-${this.openedAt.toString(36)}`,
      type: 'open',
      via: 'ssh',
    });
    await this.layoutResume();
  }

  /** Records how long the resume was open and how far it was scrolled. */
  private leaveResume() {
    if (this.view !== 'resume' || !this.openedAt) return;
    const total = Math.max(this.resume.lines.length, 1);
    const section = this.resume.sections.findLast(
      (entry) => entry.line < this.deepest,
    );
    recordEvent({
      depth: Math.min(100, Math.round((this.deepest / total) * 100)),
      link: this.link ?? PASSWORD_LINK,
      ms: Date.now() - this.openedAt,
      section: section?.title,
      sid: `ssh-${this.openedAt.toString(36)}`,
      type: 'read',
      via: 'ssh',
    });
    this.openedAt = 0;
  }

  private scroll(delta: number) {
    const max = Math.max(0, this.resume.lines.length - this.pageHeight);
    this.top = Math.max(0, Math.min(this.top + delta, max));
    this.deepest = Math.max(
      this.deepest,
      Math.min(this.top + this.pageHeight, this.resume.lines.length),
    );
    this.draw();
  }

  private key(data: string) {
    if (data === '\u0003' || data === '\u0004') return this.close(); // ^C ^D

    if (this.view === 'code') {
      if (data === '\u001B') {
        this.view = 'home';
      } else if (data === '\r' || data === '\n') {
        const link = resolveCode(this.input);
        this.input = '';
        if (link) {
          this.link = link;
          void this.openResume();
          return;
        }
        this.tries += 1;
        if (this.tries >= MAX_CODE_TRIES) return this.close();
        this.message = 'That code is not valid.';
      } else if (data === '\u007F' || data === '\b') {
        this.input = this.input.slice(0, -1);
      } else if (/^[ -~]+$/u.test(data) && this.input.length < 80) {
        this.input += data;
        this.message = '';
      }
      return this.draw();
    }

    if (this.view === 'resume') {
      const page = this.pageHeight - 1;
      const moves: Record<string, number> = {
        '\r': 1,
        '\u001B[5~': -page,
        '\u001B[6~': page,
        '\u001B[A': -1,
        '\u001B[B': 1,
        ' ': page,
        G: Number.MAX_SAFE_INTEGER,
        b: -page,
        d: Math.ceil(page / 2),
        g: -Number.MAX_SAFE_INTEGER,
        j: 1,
        k: -1,
        u: -Math.ceil(page / 2),
      };
      if (data === 'q' || data === '\u001B') {
        this.leaveResume();
        this.view = 'home';
        return this.draw();
      }
      if (data in moves) this.scroll(moves[data]);
      return;
    }

    // home
    if (data === 'q' || data === '\u001B') return this.close();
    if (data === 'r' || data === '\r') {
      if (this.link) {
        void this.openResume();
      } else {
        this.view = 'code';
        this.message = '';
        this.draw();
      }
    }
  }

  private draw() {
    if (this.closed) return;
    const pad = ' '.repeat(Math.max(2, Math.floor((this.cols - 88) / 2)));
    let body: string[];
    let footer: string;

    if (this.view === 'resume') {
      body = this.resume.lines.slice(this.top, this.top + this.pageHeight);
      const total = Math.max(this.resume.lines.length, 1);
      const percent = Math.min(
        100,
        Math.round(((this.top + this.pageHeight) / total) * 100),
      );
      footer = `↑↓ scroll · space page · q back${' '.repeat(6)}${percent}%`;
    } else if (this.view === 'code') {
      body = [
        '',
        `  ${style.bold('Resume')}`,
        '',
        '  The resume needs the code from your personal link',
        `  ${style.dim('(the part after /r/), or the password you were given.')}`,
        '',
        `  code  ${'•'.repeat(this.input.length)}▏`,
        '',
        `  ${this.message}`,
      ];
      footer = 'enter confirm · esc back';
    } else {
      body = this.home;
      footer = 'r resume · q quit';
    }

    const visible = body.slice(0, this.pageHeight);
    const blank = Math.max(0, this.pageHeight - visible.length);
    const out = [
      '\u001B[H',
      ...visible.map((line) => `${pad}${line}\u001B[K\r\n`),
      '\u001B[K\r\n'.repeat(blank),
      `\u001B[K\r\n${pad}${style.dim(footer)}\u001B[K`,
    ];
    this.stream.write(out.join(''));
  }

  close() {
    if (this.closed) return;
    this.leaveResume();
    this.closed = true;
    this.stream.write('\u001B[?25h\u001B[?1049l'); // cursor back, leave screen
    this.stream.exit(0);
    this.stream.end();
  }
}

// ---------------------------------------------------------------------------
// One-shot commands: `ssh host <command>` and sessions without a terminal
// ---------------------------------------------------------------------------

function splitArguments(command: string): string[] {
  return (command.match(/"[^"]*"|'[^']*'|\S+/gu) ?? []).map((part) =>
    /^["'].*["']$/u.test(part) ? part.slice(1, -1) : part,
  );
}

async function runCommand(
  command: string,
  stream: ServerChannel,
  context: Context,
) {
  const argv = splitArguments(printable(command).slice(0, 500));
  const print = (lines: string[]) => stream.write(`${lines.join('\n')}\n`);
  let status = 0;

  try {
    if (argv.length === 0) {
      print(card(await posts()));
    } else if (OWNER_COMMANDS.has(argv[0])) {
      if (context.owner) {
        print(runOwnerCommand(argv));
      } else {
        print(['Not allowed.']);
        status = 1;
      }
    } else if (argv[0] === 'resume' || argv[0] === 'pdf') {
      if (!context.link) {
        print([
          `Use your code as the user name: ssh <code>@${SSH_HOST} ${argv[0]}`,
        ]);
        status = 1;
      } else if (argv[0] === 'pdf') {
        stream.write(
          Buffer.from(await renderResumePdf(await getResumeMarkdown())),
        );
        recordEvent({
          ip: hashAddress(context.address),
          link: context.link,
          type: 'export',
          via: 'ssh',
        });
      } else {
        const { lines } = renderMarkdown(await getResumeMarkdown(), 80);
        print([...lines, ...resumeFooter(context.link)]);
        recordEvent({
          ip: hashAddress(context.address),
          link: context.link,
          type: 'open',
          via: 'ssh',
        });
      }
    } else {
      print(['Commands: resume, pdf']);
      status = 1;
    }
  } catch (error) {
    console.error('ssh: command failed', error);
    print(['Something went wrong.']);
    status = 1;
  }
  stream.exit(status);
  stream.end();
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

const perAddress = new Map<string, number>();
let connections = 0;

const server = new Server(
  { hostKeys: [hostKey()], ident: 'pertermann.de' },
  (client, info) => {
    const address = info.ip;
    const here = (perAddress.get(address) ?? 0) + 1;
    connections += 1;
    perAddress.set(address, here);
    if (connections > MAX_CONNECTIONS || here > MAX_PER_ADDRESS) client.end();

    const context: Context = { address, owner: false };
    let screen: Screen | undefined;
    let idle: NodeJS.Timeout;
    const touch = () => {
      clearTimeout(idle);
      idle = setTimeout(() => client.end(), IDLE_MS);
    };
    touch();
    const limit = setTimeout(() => client.end(), MAX_SESSION_MS);

    client.on('authentication', (auth) => {
      context.link = resolveToken(auth.username)?.token;

      if (auth.method === 'publickey') {
        const known = ownerKeys().some((key) => key.equals(auth.key.data));
        if (!known) return auth.reject(['keyboard-interactive', 'password']);
        if (!auth.signature) return auth.accept(); // "would this key work?"
        const key = utils.parseKey(auth.key.data);
        const valid =
          !(key instanceof Error) &&
          auth.blob !== undefined &&
          key.verify(auth.blob, auth.signature, auth.hashAlgo) === true;
        if (!valid) return auth.reject(['keyboard-interactive', 'password']);
        context.owner = true;
        return auth.accept();
      }
      // Everyone else is a guest. "none" is refused first so that a client
      // gets the chance to offer its key, which is how the owner is recognised.
      return auth.method === 'keyboard-interactive' ||
        auth.method === 'password'
        ? auth.accept()
        : auth.reject(['publickey', 'keyboard-interactive', 'password']);
    });

    client.on('ready', () => {
      client.on('session', (acceptSession) => {
        const session = acceptSession();
        let size: { cols: number; rows: number } | undefined;

        session.on('pty', (accept, _reject, pty) => {
          size = { cols: pty.cols, rows: pty.rows };
          accept?.();
        });
        session.on('window-change', (accept, _reject, change) => {
          size = { cols: change.cols, rows: change.rows };
          screen?.resize(change.cols, change.rows);
          accept?.();
        });
        session.on('shell', (accept) => {
          const stream = accept();
          stream.on('data', touch);
          if (!size) return void runCommand('', stream, context);
          screen = new Screen(stream, context, size);
          void screen.start();
        });
        session.on('exec', (accept, _reject, exec) => {
          void runCommand(exec.command, accept(), context);
        });
        // No file transfer, no agent or X11 forwarding, no environment.
        session.on('sftp', (_accept, reject) => reject?.());
        session.on('subsystem', (_accept, reject) => reject?.());
        session.on('auth-agent', (_accept, reject) => reject?.());
        session.on('x11', (_accept, reject) => reject?.());
        session.on('env', (_accept, reject) => reject?.());
      });
    });

    // No port forwarding in either direction.
    client.on('request', (_accept, reject) => reject?.());
    client.on('tcpip', (_accept, reject) => reject());
    client.on('error', () => {
      // resets and scanners: nothing to do
    });
    client.on('close', () => {
      clearTimeout(idle);
      clearTimeout(limit);
      screen?.close();
      connections -= 1;
      const left = (perAddress.get(address) ?? 1) - 1;
      if (left > 0) perAddress.set(address, left);
      else perAddress.delete(address);
    });
  },
);

server.listen(PORT, BIND, () => {
  console.log(`ssh: listening on ${BIND}:${PORT} (data in ${DATA_DIR})`);
  console.log(`ssh: ${ownerKeys().length} owner key(s) loaded`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    process.exit(0);
  });
}

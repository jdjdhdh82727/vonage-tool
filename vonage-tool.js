#!/usr/bin/env node
"use strict";

const { Command } = require("commander");
const readline = require("node:readline/promises");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const program = new Command();

const VERSION = "1.0.0";
const API = "https://api.nexmo.com";
const REST = "https://rest.nexmo.com";

const CONFIG_DIR = path.join(os.homedir(), ".vonage-tool");
const AUTH_FILE = path.join(CONFIG_DIR, "auth.json");

program
  .name("vonage-tool")
  .description("Vonage API command-line manager")
  .version(VERSION, "-v, --version");

function ensureConfig() {
  fs.mkdirSync(CONFIG_DIR, {
    recursive: true,
    mode: 0o700
  });
}

function loadAuth() {
  ensureConfig();

  if (!fs.existsSync(AUTH_FILE)) {
    throw new Error("Not authenticated. Run: vonage-tool auth login");
  }

  return JSON.parse(fs.readFileSync(AUTH_FILE, "utf8"));
}

function saveAuth(data) {
  ensureConfig();

  fs.writeFileSync(
    AUTH_FILE,
    JSON.stringify(data, null, 2),
    { mode: 0o600 }
  );

  fs.chmodSync(AUTH_FILE, 0o600);
}

function deleteAuth() {
  if (fs.existsSync(AUTH_FILE)) {
    fs.unlinkSync(AUTH_FILE);
  }
}

async function promptCredentials() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  try {
    const apiKey = await rl.question("Vonage API Key: ");
    const apiSecret = await rl.question("Vonage API Secret: ");
    const appId = await rl.question("Vonage Application ID: ");
    const jwt = await rl.question("Vonage JWT (optional): ");

    saveAuth({
      apiKey: apiKey.trim(),
      apiSecret: apiSecret.trim(),
      appId: appId.trim(),
      jwt: jwt.trim(),
      authenticatedAt: new Date().toISOString()
    });

    console.log("Vonage authentication credentials saved.");
  } finally {
    rl.close();
  }
}

function requireBasicAuth(auth) {
  if (!auth.apiKey || !auth.apiSecret) {
    throw new Error("API key and API secret are required.");
  }

  return "Basic " + Buffer.from(
    `${auth.apiKey}:${auth.apiSecret}`
  ).toString("base64");
}

function requireJwt(auth) {
  if (!auth.jwt) {
    throw new Error("JWT missing. Run jwt generate or auth login.");
  }

  return `Bearer ${auth.jwt}`;
}

function printJSON(data) {
  console.log(JSON.stringify(data, null, 2));
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.headers || {})
    }
  });

  const contentType = response.headers.get("content-type") || "";
  const result = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status}: ${
        typeof result === "string"
          ? result
          : JSON.stringify(result)
      }`
    );
  }

  printJSON(result);
  return result;
}

function jsonBody(data) {
  return {
    "Content-Type": "application/json",
    body: JSON.stringify(data)
  };
}

// AUTH COMMANDS

const auth = program
  .command("auth")
  .description("Manage Vonage authentication");

auth
  .command("login")
  .description("Login using Vonage credentials")
  .action(promptCredentials);

auth
  .command("status")
  .description("Check authentication status")
  .action(() => {
    try {
      const data = loadAuth();

      console.log("Authenticated: yes");
      console.log("API Key:", data.apiKey ? "configured" : "missing");
      console.log("API Secret:", data.apiSecret ? "configured" : "missing");
      console.log("Application ID:", data.appId || "missing");
      console.log("JWT:", data.jwt ? "configured" : "missing");
      console.log("Authenticated at:", data.authenticatedAt || "unknown");
    } catch {
      console.log("Authenticated: no");
    }
  });

auth
  .command("logout")
  .description("Logout and remove saved credentials")
  .action(() => {
    deleteAuth();
    console.log("Logged out. Credentials removed.");
  });

// LOCAL JWT GENERATOR

const jwt = program
  .command("jwt")
  .description("Generate Vonage application JWT");

jwt
  .command("generate")
  .description("Generate a JWT using a private key file")
  .requiredOption("-k, --private-key <file>", "Private key PEM file")
  .option("-a, --app-id <id>", "Vonage application ID")
  .option("-e, --expires <seconds>", "JWT lifetime in seconds", "3600")
  .option("-o, --output <file>", "Save JWT to a file")
  .action((options) => {
    const credentials = loadAuth();

    const appId = options.appId || credentials.appId;

    if (!appId) {
      throw new Error("Application ID is required.");
    }

    const privateKeyPath = path.resolve(options.privateKey);

    if (!fs.existsSync(privateKeyPath)) {
      throw new Error(`Private key not found: ${privateKeyPath}`);
    }

    const privateKey = fs.readFileSync(privateKeyPath, "utf8");

    const now = Math.floor(Date.now() / 1000);
    const expires = Number(options.expires);

    if (!Number.isInteger(expires) || expires < 1 || expires > 86400) {
      throw new Error("JWT expiration must be between 1 and 86400 seconds.");
    }

    const header = {
      alg: "RS256",
      typ: "JWT"
    };

    const payload = {
      application_id: appId,
      iat: now,
      exp: now + expires,
      jti: crypto.randomUUID(),
      acl: {
        paths: {
          "/*": {}
        }
      }
    };

    const encode = (value) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");

    const unsigned = `${encode(header)}.${encode(payload)}`;

    const signature = crypto.sign(
      "RSA-SHA256",
      Buffer.from(unsigned),
      {
        key: privateKey,
        padding: crypto.constants.RSA_PKCS1_PADDING
      }
    ).toString("base64url");

    const token = `${unsigned}.${signature}`;

    credentials.appId = appId;
    credentials.jwt = token;
    saveAuth(credentials);

    if (options.output) {
      fs.writeFileSync(options.output, token + "\n", {
        mode: 0o600
      });
      console.log(`JWT saved to ${options.output}`);
    } else {
      console.log(token);
    }
  });

// SMS

const sms = program
  .command("sms")
  .description("SMS operations");

sms
  .command("send")
  .requiredOption("--from <sender>", "Sender ID")
  .requiredOption("--to <number>", "Destination number")
  .requiredOption("--text <message>", "SMS message")
  .description("Send an SMS")
  .action(async (options) => {
    const credentials = loadAuth();

    const body = new URLSearchParams({
      api_key: credentials.apiKey,
      api_secret: credentials.apiSecret,
      from: options.from,
      to: options.to,
      text: options.text
    });

    await request(`${REST}/sms/json`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body
    });
  });

// MESSAGES API

const messages = program
  .command("messages")
  .description("Vonage Messages API");

messages
  .command("send")
  .requiredOption("--from <sender>", "Sender")
  .requiredOption("--to <number>", "Recipient")
  .requiredOption("--text <message>", "Message")
  .option("--channel <channel>", "sms or whatsapp", "sms")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v1/messages`, {
      method: "POST",
      headers: {
        Authorization: requireJwt(credentials),
        ...jsonBody({
          message_type: "text",
          channel: options.channel,
          from: options.from,
          to: options.to,
          text: options.text
        })
      }
    });
  });

// ACCOUNT BALANCE

program
  .command("balance")
  .description("Get Vonage account balance")
  .action(async () => {
    const credentials = loadAuth();

    const url = new URL(`${REST}/account/get-balance`);
    url.searchParams.set("api_key", credentials.apiKey);
    url.searchParams.set("api_secret", credentials.apiSecret);

    await request(url.toString());
  });

// VERIFY API

const verify = program
  .command("verify")
  .description("Vonage Verify v2");

verify
  .command("start")
  .requiredOption("--brand <brand>", "Brand name")
  .requiredOption("--to <number>", "Phone number")
  .option("--channel <channel>", "Verification channel", "sms")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v2/verify`, {
      method: "POST",
      headers: {
        Authorization: requireBasicAuth(credentials),
        ...jsonBody({
          brand: options.brand,
          workflow: [{
            channel: options.channel,
            to: options.to
          }]
        })
      }
    });
  });

verify
  .command("check")
  .requiredOption("--id <requestId>", "Verification request ID")
  .requiredOption("--code <code>", "Verification code")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v2/verify/${encodeURIComponent(options.id)}`, {
      method: "POST",
      headers: {
        Authorization: requireBasicAuth(credentials),
        ...jsonBody({ code: options.code })
      }
    });
  });

verify
  .command("cancel")
  .requiredOption("--id <requestId>", "Verification request ID")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v2/verify/${encodeURIComponent(options.id)}`, {
      method: "DELETE",
      headers: {
        Authorization: requireBasicAuth(credentials)
      }
    });
  });

// PHONE NUMBER INSIGHT

const insight = program
  .command("insight")
  .description("Phone number insight");

for (const level of ["basic", "standard", "advanced"]) {
  insight
    .command(level)
    .requiredOption("--number <number>", "Phone number")
    .action(async (options) => {
      const credentials = loadAuth();

      const url = new URL(`${API}/ni/${level}/json`);
      url.searchParams.set("api_key", credentials.apiKey);
      url.searchParams.set("api_secret", credentials.apiSecret);
      url.searchParams.set("number", options.number);

      await request(url.toString());
    });
}

// PHONE NUMBERS

const numbers = program
  .command("numbers")
  .description("Manage Vonage virtual numbers");

numbers
  .command("list")
  .action(async () => {
    const credentials = loadAuth();
    const url = new URL(`${REST}/account/numbers`);

    url.searchParams.set("api_key", credentials.apiKey);
    url.searchParams.set("api_secret", credentials.apiSecret);

    await request(url.toString());
  });

numbers
  .command("search")
  .requiredOption("--country <code>", "Country code")
  .option("--features <features>", "Features", "SMS,VOICE")
  .action(async (options) => {
    const credentials = loadAuth();
    const url = new URL(`${REST}/number/search`);

    url.searchParams.set("api_key", credentials.apiKey);
    url.searchParams.set("api_secret", credentials.apiSecret);
    url.searchParams.set("country", options.country);
    url.searchParams.set("features", options.features);

    await request(url.toString());
  });

for (const operation of ["buy", "cancel"]) {
  numbers
    .command(operation)
    .requiredOption("--country <code>", "Country code")
    .requiredOption("--number <number>", "Phone number")
    .action(async (options) => {
      const credentials = loadAuth();
      const url = new URL(`${REST}/number/${operation}`);

      url.searchParams.set("api_key", credentials.apiKey);
      url.searchParams.set("api_secret", credentials.apiSecret);

      await request(url.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          country: options.country,
          msisdn: options.number
        })
      });
    });
}

// APPLICATIONS

const applications = program
  .command("applications")
  .description("Manage Vonage applications");

applications
  .command("list")
  .action(async () => {
    const credentials = loadAuth();

    await request(`${API}/v2/applications`, {
      headers: {
        Authorization: requireBasicAuth(credentials)
      }
    });
  });

applications
  .command("create")
  .requiredOption("--name <name>", "Application name")
  .option("--json <json>", "Capabilities JSON", "{}")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v2/applications`, {
      method: "POST",
      headers: {
        Authorization: requireBasicAuth(credentials),
        ...jsonBody({
          name: options.name,
          capabilities: JSON.parse(options.json)
        })
      }
    });
  });

applications
  .command("get")
  .requiredOption("--id <id>", "Application ID")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v2/applications/${encodeURIComponent(options.id)}`, {
      headers: {
        Authorization: requireBasicAuth(credentials)
      }
    });
  });

applications
  .command("delete")
  .requiredOption("--id <id>", "Application ID")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v2/applications/${encodeURIComponent(options.id)}`, {
      method: "DELETE",
      headers: {
        Authorization: requireBasicAuth(credentials)
      }
    });
  });

// VOICE API

const calls = program
  .command("calls")
  .description("Vonage Voice API");

calls
  .command("create")
  .requiredOption("--to <number>", "Destination")
  .requiredOption("--from <number>", "Caller ID")
  .requiredOption("--text <text>", "Text to speak")
  .action(async (options) => {
    const credentials = loadAuth();

    await request(`${API}/v1/calls`, {
      method: "POST",
      headers: {
        Authorization: requireJwt(credentials),
        ...jsonBody({
          to: [{ type: "phone", number: options.to }],
          from: { type: "phone", number: options.from },
          ncco: [{
            action: "talk",
            text: options.text
          }]
        })
      }
    });
  });

calls
  .command("list")
  .action(async () => {
    const credentials = loadAuth();

    await request(`${API}/v1/calls`, {
      headers: {
        Authorization: requireJwt(credentials)
      }
    });
  });

for (const operation of ["get", "hangup", "talk", "dtmf"]) {
  calls
    .command(operation)
    .requiredOption("--id <id>", "Call UUID")
    .option("--text <text>", "Speech text")
    .option("--digits <digits>", "DTMF digits")
    .action(async (options) => {
      const credentials = loadAuth();
      const id = encodeURIComponent(options.id);

      let url = `${API}/v1/calls/${id}`;
      let method = "GET";
      let body;

      if (operation === "hangup") {
        method = "PUT";
        body = { action: "hangup" };
      } else if (operation === "talk") {
        method = "PUT";
        url += "/talk";
        body = { text: options.text };
      } else if (operation === "dtmf") {
        method = "PUT";
        url += "/dtmf";
        body = { digits: options.digits };
      }

      await request(url, {
        method,
        headers: {
          Authorization: requireJwt(credentials),
          ...(body ? jsonBody(body) : {})
        }
      });
    });
}

// GENERIC AUTHENTICATED API REQUEST
// Covers Video, Conversations, Users, Meetings, Reports,
// redaction, recordings, broadcasts, and other endpoints.

program
  .command("api")
  .description("Make an authenticated Vonage API request")
  .argument("<method>", "GET, POST, PUT, PATCH, DELETE")
  .argument("<path>", "API path or absolute URL")
  .option("--auth <type>", "jwt, basic, or none", "jwt")
  .option("--json <json>", "JSON request body")
  .option("--host <url>", "API base URL", API)
  .action(async (method, apiPath, options) => {
    const credentials = loadAuth();
    const verb = method.toUpperCase();

    if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(verb)) {
      throw new Error("Unsupported HTTP method.");
    }

    const url = /^https?:\/\//i.test(apiPath)
      ? apiPath
      : `${options.host.replace(/\/$/, "")}/${apiPath.replace(/^\//, "")}`;

    const headers = {};

    if (options.auth === "jwt") {
      headers.Authorization = requireJwt(credentials);
    } else if (options.auth === "basic") {
      headers.Authorization = requireBasicAuth(credentials);
    } else if (options.auth !== "none") {
      throw new Error("Auth must be jwt, basic, or none.");
    }

    if (options.json !== undefined) {
      Object.assign(headers, jsonBody(JSON.parse(options.json)));
    }

    await request(url, {
      method: verb,
      headers
    });
  });

// RUN

program.parseAsync(process.argv).catch((error) => {
  console.error("Error:", error.message);
  process.exitCode = 1;
});

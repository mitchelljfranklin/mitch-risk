import { describe, expect, it } from "vitest";
import nodemailer from "nodemailer";

type JsonMessage = {
  from: { address: string; name: string };
  to: { address: string; name: string }[];
  subject: string;
  text: string;
  html: string;
  attachments?: {
    filename: string;
    contentType: string;
    encoding: string;
    content: string;
  }[];
};

async function composeMessage(from: string): Promise<JsonMessage> {
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const info = (await transport.sendMail({
    from,
    to: "recipient@example.test",
    subject: "Compatibility check",
    text: "Plain text body",
    html: "<p>HTML body</p>",
    attachments: [
      {
        filename: "report.pdf",
        content: Buffer.from("%PDF-1.7 test"),
        contentType: "application/pdf",
      },
    ],
  })) as { message: string };
  return JSON.parse(info.message) as JsonMessage;
}

describe("nodemailer runtime compatibility", () => {
  it("composes app-shaped messages with the installed nodemailer", async () => {
    const message = await composeMessage(
      "Mitch‑Risk <notifications@example.test>",
    );

    expect(message.from).toEqual({
      address: "notifications@example.test",
      name: "Mitch‑Risk",
    });
    expect(message.to).toEqual([
      { address: "recipient@example.test", name: "" },
    ]);
    expect(message.subject).toBe("Compatibility check");
    expect(message.text).toBe("Plain text body");
    expect(message.html).toBe("<p>HTML body</p>");
    expect(message.attachments).toEqual([
      {
        filename: "report.pdf",
        contentType: "application/pdf",
        encoding: "base64",
        content: Buffer.from("%PDF-1.7 test").toString("base64"),
      },
    ]);
  });

  it("accepts admin-entered sender names with punctuation", async () => {
    const message = await composeMessage(
      "Acme, Inc. <notifications@example.test>",
    );

    expect(message.from).toEqual({
      address: "notifications@example.test",
      name: "Acme, Inc.",
    });
  });
});

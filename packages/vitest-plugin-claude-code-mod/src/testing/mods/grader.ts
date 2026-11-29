import type { On } from "../kit.js";

export function register(on: On): void {
  on("command.run", { command: "grade" }, async ($, e) => {
    const reply = (await $.model.complete({
      model: "haiku",
      system: "Grade the sentence. Start your reply with PASS or FAIL.",
      prompt: e.args,
    })) as { isAnswered: boolean; text: string };
    const passed = reply.isAnswered && reply.text.startsWith("PASS");
    return { text: passed ? "Passed" : "Try again" };
  });
}

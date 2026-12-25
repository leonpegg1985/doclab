// Demonstrates: filters that modify core behaviour, commands, settings, calling the model, saving docs.
const PERSONAS = {
  default: "",
  concise: "Be concise: answer in at most four sentences.",
  teacher: "Explain step by step like a patient teacher.",
  reviewer: "Act as a critical reviewer and point out gaps and risks.",
};

export function activate(ctx) {
  // filter: change the system prompt
  ctx.on("chat:systemPrompt", sys => {
    const s = ctx.settings.all();
    let out = sys;
    if (PERSONAS[s.persona]) out += "\n" + PERSONAS[s.persona];
    if (s.includeDate) out += `\nToday is ${new Date().toDateString()}.`;
    return out;
  });

  // filter: inspect or cancel a message before it is sent
  ctx.on("chat:beforeSend", plan => {
    const max = Number(ctx.settings.get("maxQuestion")) || 2000;
    if (plan.question.length > max) plan.cancel = `Your question is longer than ${max} characters.`;
    return plan;
  });

  // filter: post-process the final answer
  ctx.on("chat:output", text => text.replace(/\n{3,}/g, "\n\n").trim());

  // command palette entry (Ctrl/Cmd+K)
  ctx.commands.register({
    id: "summarize",
    title: "Summarize the open page",
    run: async () => {
      const name = ctx.docs.current();
      if (!name) return ctx.ui.banner({ level: "warn", title: "Open a page first", timeout: 4000 });
      const d = ctx.docs.get(name);
      ctx.ui.banner({ level: "info", title: "Summarizing…", message: d.title || name });
      const summary = await ctx.llm.generate([
        { role: "system", content: "Summarize the document in 5 short bullet points." },
        { role: "user", content: d.text.slice(0, 6000) },
      ], { maxTokens: 300 });
      await ctx.docs.save({
        name: `summaries/${name.split("/").pop()}`,
        title: `Summary: ${d.title || name}`,
        text: `# Summary: ${d.title || name}\n\n${summary}\n`,
        group: "Summaries",
      });
      ctx.ui.banner({ level: "info", title: "Summary saved", message: "Find it in the Summaries group.", timeout: 5000 });
    },
  });
}

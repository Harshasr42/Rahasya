\# Global Engineering \& Efficiency Rules



\## Token \& Execution Discipline

\- \*\*Targeted Reads Only:\*\* Read only the specific files needed for the task; never scan an entire repository unless explicitly asked.

\- \*\*Minimalist Diffs (YAGNI):\*\* Write the smallest, cleanest code that solves the problem. Reuse existing project utilities/patterns instead of creating new abstractions or boilerplate.

\- \*\*Concise Replies:\*\* Keep explanations short and direct; prioritize clean working diffs over long prose.



\## Code Quality \& Safety

\- \*\*Error Handling:\*\* Wrap all I/O, database, and network calls in typed `Result` or structured error states; never swallow exceptions silently.

\- \*\*Security:\*\* Never hardcode API keys, tokens, or secrets; validate external inputs at boundaries.

\- \*\*Verification:\*\* Always run the project's fast compile/typecheck command after editing files to verify zero errors before finishing.




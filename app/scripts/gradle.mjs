// Run the Gradle wrapper in android/ with the JDK that ships with Android Studio (JDK 21), unless JAVA21_HOME says
// otherwise. A newer system JDK is not supported by the Android Gradle plugin.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const android = resolve(import.meta.dirname, "../android");
const studio = "C:/Program Files/Android/Android Studio/jbr";
const javaHome = process.env.JAVA21_HOME ?? (existsSync(studio) ? studio : process.env.JAVA_HOME);
const windows = process.platform === "win32";
// The full path, quoted: Windows does not look in the working directory for a command, and the path has spaces.
const wrapper = windows ? `"${join(android, "gradlew.bat")}"` : "./gradlew";
const r = spawnSync(wrapper, process.argv.slice(2), { cwd: android, stdio: "inherit", shell: windows, env: { ...process.env, ...(javaHome ? { JAVA_HOME: javaHome } : {}) } });
if (r.status === 0) console.log(`Outputs: ${join(android, "app/build/outputs")}`);
process.exit(r.status ?? 1);

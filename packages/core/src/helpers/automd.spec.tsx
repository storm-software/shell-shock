/* -------------------------------------------------------------------

                  🗲 Storm Software - Shell Shock

 This code was released as part of the Shell Shock project. Shell Shock
 is maintained by Storm Software under the Apache-2.0 license, and is
 free for commercial and private use. For more information, please visit
 our licensing page at https://stormsoftware.com/licenses/projects/shell-shock.

 Website:                  https://stormsoftware.com
 Repository:               https://github.com/storm-software/shell-shock
 Documentation:            https://docs.stormsoftware.com/projects/shell-shock
 Contact:                  https://stormsoftware.com/contact

 SPDX-License-Identifier:  Apache-2.0

 ------------------------------------------------------------------- */

import { transform } from "automd";
import type { Context } from "../types/context";
import { vhs } from "./automd";

const render = async (
  recording: object | undefined,
  markdown = "<!-- automd:vhs -->\n<!-- /automd -->\n"
) =>
  (
    await transform(markdown, {
      prefix: ["automd"],
      generators: { vhs: vhs({ config: { recording } } as unknown as Context) }
    } as never)
  ).contents;

const recording = {
  title: "Playground CLI",
  readme: "/project/README.md",
  image: "/project/assets/demo.gif"
};

describe("vhs", () => {
  it("embeds the recording, and gives the same result again", async () => {
    const contents = await render(recording);
    expect(contents).toBe(
      "<!-- automd:vhs -->\n\n![Playground CLI demo](assets/demo.gif)\n\n<!-- /automd -->\n"
    );
    expect(await render(recording, contents)).toBe(contents);
  });

  it("resolves the image from the README, and escapes the title and URL", async () => {
    expect(
      await render({
        title: "My [new]\n`CLI`",
        readme: "/project/docs/guide/README.md",
        image: "/project/my assets/demo (1)#é.gif"
      })
    ).toContain(
      "![My \\[new\\] \\`CLI\\` demo](../../my%20assets/demo%20%281%29%23%C3%A9.gif)"
    );
  });

  it("keeps the current contents when there is no recording", async () => {
    const existing =
      "<!-- automd:vhs -->\n\n![Old](old.gif)\n\n<!-- /automd -->\n";
    expect(await render({ title: "CLI" }, existing)).toBe(existing);
    expect(await render(undefined, existing)).toBe(existing);
  });
});

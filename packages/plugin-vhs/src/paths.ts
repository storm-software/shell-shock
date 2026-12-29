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

import { realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { assertTypeable } from "./tape";

function isInside(root: string, path: string): boolean {
  const child = relative(root, path);

  return (
    child !== "" &&
    child !== ".." &&
    !child.startsWith(`..${sep}`) &&
    !isAbsolute(child)
  );
}

/** Resolves symbolic links in the part of the path that already exists. */
function resolveLinks(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;

    return resolve(resolveLinks(dirname(path)), relative(dirname(path), path));
  }
}

/**
 * Normalizes a path from the configuration to a slash-separated path relative to the project root.
 *
 * @throws When the path is outside of the project root, including through a symbolic link.
 */
export function getProjectPath(
  root: string,
  path: string,
  label: string
): string {
  assertTypeable(path, label);

  const absolute = resolve(root, path);
  if (
    !path ||
    !isInside(root, absolute) ||
    !isInside(realpathSync(root), resolveLinks(absolute))
  ) {
    throw new Error(
      `The VHS plugin requires ${label} to be inside the project, but received ${JSON.stringify(path)}.`
    );
  }

  return relative(root, absolute).split(sep).join("/");
}

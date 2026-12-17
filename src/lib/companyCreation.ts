/** A website on the public page must be an absolute link, even when typed as a domain. */
export function companyWebsite(value: string): string | null {
  const raw = value.trim();
  if (!raw) return "";
  if (/\s/.test(raw) || (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw))) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.username || url.password || !/^[^.]+(?:\.[^.]+)+$/.test(url.hostname)) return null;
    return url.href.length <= 300 ? url.href : null;
  } catch {
    return null;
  }
}

export function logoProblem(file: Pick<File, "size" | "type">): string | null {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return "Choose a PNG, JPG or WebP image.";
  if (!file.size || file.size >= 5 * 1024 * 1024) return "Choose a non-empty image under 5 MB.";
  return null;
}

export interface PageTasks {
  logo?: File;
  tagline?: string;
  companyDescription?: string;
  finish?: boolean;
}

/** The page is already public. Retry only the remaining work, never the creation request. */
export async function finishPage(
  tasks: PageTasks,
  actions: {
    upload: (file: File) => Promise<unknown>;
    update: (fields: { tagline?: string; companyDescription?: string }) => Promise<unknown>;
    finish: () => Promise<unknown>;
  },
): Promise<PageTasks> {
  const remaining: PageTasks = {};
  if (tasks.tagline || tasks.companyDescription) {
    const fields = {
      ...(tasks.tagline && { tagline: tasks.tagline }),
      ...(tasks.companyDescription && { companyDescription: tasks.companyDescription }),
    };
    try {
      await actions.update(fields);
    } catch {
      Object.assign(remaining, fields);
    }
  }
  if (tasks.logo) {
    try {
      await actions.upload(tasks.logo);
    } catch {
      remaining.logo = tasks.logo;
    }
  }
  if (tasks.finish) {
    try {
      await actions.finish();
    } catch {
      remaining.finish = true;
    }
  }
  return remaining;
}

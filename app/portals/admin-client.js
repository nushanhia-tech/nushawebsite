export async function adminAccountRequest(db, method, body) {
  const { data } = await db.auth.getSession();
  if (!data.session) throw new Error("Sign in again to continue.");
  const response = await fetch("/api/portal/accounts", {
    method,
    headers: {
      Authorization: "Bearer " + data.session.access_token,
      "Content-Type": "application/json",
    },
    cache: "no-store",
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) {
    console.error("[Admin Account Request Failed]", method, response.status, result);
    throw new Error(result.error || "The account request failed.");
  }
  return result;
}

export async function revalidatePublicSite(db) {
  if (!db) return;
  try {
    const { data } = await db.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return;
    const response = await fetch("/api/portal/revalidate", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      console.error("[Public Site Revalidation Failed]", response.status, result);
    }
  } catch (error) {
    console.error("[Public Site Revalidation Error]", error);
  }
}

export async function csvRows(file, columns, maxRows = 250) {
  if (!file || file.size > 500_000)
    throw new Error("Choose a CSV file under 500 KB.");
  const { default: Papa } = await import("papaparse");
  const result = Papa.parse((await file.text()).replace(/^\ufeff/, ""), {
    skipEmptyLines: "greedy",
  });
  const rows = result.data.slice(1);
  const allowed = Array.isArray(columns) ? columns : [columns];
  const expectedCols = result.data[0]?.length;
  if (
    result.errors.length ||
    rows.length < 1 ||
    rows.length > maxRows ||
    !allowed.includes(expectedCols) ||
    rows.some((row) => row.length !== expectedCols)
  ) {
    throw new Error(
      "Check the CSV header, column count, and maximum of " +
        maxRows +
        " data rows.",
    );
  }
  return rows.map((row) => row.map((text) => text.trim()));
}

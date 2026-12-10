import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

async function signIn(page: import("@playwright/test").Page, username: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Moodleユーザー名").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "Moodleでログイン" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; pointer-events: none !important; }" });
}

test("student cockpit reads the mock Moodle core routes without exposing a token", async ({ page }) => {
  await signIn(page, "alice", "alice-password");

  await expect(page.getByRole("heading", { name: "学習ワークスペース" })).toBeVisible();
  await page.keyboard.press("Control+K");
  const commandDialog = page.getByRole("dialog", { name: "移動・検索" });
  await expect(commandDialog).toBeVisible();
  const commandGeometry = await commandDialog.locator("section").evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { bottom: rect.bottom, left: rect.left, right: rect.right, top: rect.top };
  });
  expect(commandGeometry.top).toBeGreaterThanOrEqual(0);
  expect(commandGeometry.left).toBeGreaterThanOrEqual(0);
  expect(commandGeometry.right).toBeLessThanOrEqual(1280);
  expect(commandGeometry.bottom).toBeLessThanOrEqual(900);
  const commandOptionGeometry = await commandDialog.getByRole("option").first().evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { height: rect.height, width: rect.width };
  });
  expect(commandOptionGeometry.height).toBeLessThanOrEqual(64);
  expect(commandOptionGeometry.width).toBeGreaterThan(300);
  const focusRingClearance = await commandDialog.getByTestId("command-search").evaluate((element) => {
    const scrollContainer = element.parentElement?.parentElement;
    if (scrollContainer === undefined || scrollContainer === null) return 0;
    return element.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top;
  });
  expect(focusRingClearance).toBeGreaterThanOrEqual(3.5);
  await commandDialog.getByLabel("検索語").fill("knowledge check");
  await expect(page.getByRole("option").filter({ hasText: "Week 1 knowledge check" })).toBeVisible();
  await page.getByRole("option").filter({ hasText: "Week 1 knowledge check" }).click();
  await expect(page).toHaveURL(/\/activities\/9105/);
  await page.goto("/courses");
  const aliceCourse = page.getByRole("main").getByRole("link", {
    name: "Introduction to Marine Biology",
  });
  await expect(aliceCourse).toBeVisible();
  await page.getByRole("button", { name: "Introduction to Marine Biologyにスターを付ける" }).click();
  await expect(page.getByRole("button", { name: "Introduction to Marine Biologyのスターを解除" })).toBeVisible();
  await aliceCourse.click();
  await expect(page.getByText("Tide pool field notes")).toBeVisible();
  await expect(page.getByText("Bring a notebook and review the safety checklist before class.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Moodle/ })).toHaveCount(0);
  await page.goto("/assignments/9101");
  await expect(page.getByRole("heading", { name: "Tide pool field notes" })).toBeVisible();
  const urlActivityResponse = await page.goto("/activities/9122");
  expect(urlActivityResponse?.status()).toBe(200);
  await expect(page).toHaveURL(/\/activities\/9122$/);
  await expect(page.getByTestId("html-activity-workspace")).toBeVisible();
  await expect(page.getByRole("heading", { name: "URL learning content" })).toBeVisible();
  await expect(page.getByRole("link", { name: "学習リソースを開く" })).toHaveAttribute("href", "https://resources.synthetic.invalid/lesson-video");
  await expect(page.getByRole("link", { name: "学習リソースを開く" })).toHaveAttribute("target", "_blank");
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "カレンダー" })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByRole("heading", { name: /Notifications|通知/ })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("synthetic-alice-token");
});

test("Windows uses Ctrl for commands and exposes an installable app manifest", async ({ page, request }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window.navigator, "platform", { configurable: true, value: "Win32" });
  });
  await signIn(page, "alice", "alice-password");
  await expect(page.getByRole("button", { name: "移動・検索" })).toContainText("CtrlK");
  await page.keyboard.press("Control+K");
  await expect(page.getByRole("dialog", { name: "移動・検索" })).toBeVisible();

  const manifestResponse = await request.get("/manifest.webmanifest");
  expect(manifestResponse.ok()).toBe(true);
  await expect.poll(async () => (await manifestResponse.json() as { display?: string }).display).toBe("standalone");
});

test("a hidden-document View Transition falls back without a recoverable error", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, "startViewTransition", {
      configurable: true,
      value() {
        const ready = Promise.reject(
          new DOMException(
            "Transition was aborted because of invalid state. Document hidden",
            "InvalidStateError",
          ),
        );
        return {
          finished: new Promise<void>((resolve) => window.setTimeout(resolve, 0)),
          ready,
          skipTransition() {},
          types: new Set<string>(),
          updateCallbackDone: ready.catch(() => undefined),
        };
      },
      writable: true,
    });
  });

  await signIn(page, "alice", "alice-password");
  await page.getByRole("navigation", { name: "主要ナビゲーション" })
    .getByRole("link", { name: "コース", exact: true })
    .click();
  await expect(page).toHaveURL(/\/courses$/);
  expect(pageErrors).not.toContainEqual(
    expect.stringContaining("Document hidden"),
  );
});

test("courses, Moodle events, and a local timetable can be organized without losing data", async ({ page }) => {
  await signIn(page, "alice", "alice-password");

  await page.goto("/courses");
  await page.getByRole("button", { name: "Introduction to Marine Biologyを一覧から非表示" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: "Introduction to Marine Biology" })).toHaveCount(0);
  await page.getByRole("button", { name: "非表示 1" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: "Introduction to Marine Biology" })).toBeVisible();
  await page.getByRole("button", { name: "Introduction to Marine Biologyを一覧へ戻す" }).click();
  await expect(page.getByRole("button", { name: "非表示 0" })).toBeVisible();

  await page.goto("/calendar");
  const eventRow = page.getByRole("listitem").filter({ hasText: "Tide pool field notes due" });
  await eventRow.getByRole("button", { name: "予定を非表示" }).click();
  await expect(page.getByText("Tide pool field notes due")).toHaveCount(0);
  await page.getByRole("button", { name: "非表示 1" }).click();
  await expect(page.getByText("Tide pool field notes due")).toBeVisible();
  await page.getByRole("button", { name: "予定を一覧へ戻す" }).click();
  await page.getByRole("button", { name: "予定一覧へ戻る" }).click();
  await expect(page.getByText("Tide pool field notes due")).toBeVisible();

  await page.goto("/timetable");
  await page.getByRole("button", { name: "授業を追加" }).click();
  await page.getByLabel("コース").selectOption("101");
  await page.getByLabel("曜日").selectOption("mon");
  await page.getByLabel("時限").selectOption("2");
  await page.getByLabel("教室（任意）").fill("1号館 203");
  await page.getByRole("button", { name: "追加", exact: true }).click();
  await expect(page.getByRole("region", { name: "時間割表" })).toContainText("Introduction to Marine Biology");
  await expect(page.getByRole("region", { name: "時間割表" })).toContainText("1号館 203");
});

test("mobile home links directly to the next assignment and course search recovers from empty results", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, "alice", "alice-password");

  const next = page.getByRole("region", { name: "次にやること" });
  await expect(next.getByRole("heading", { name: "Tide pool field notes due" })).toBeVisible();
  await next.getByRole("link", { name: "活動を開く" }).click();
  await expect(page).toHaveURL(/\/assignments\/9101$/);

  await page.goto("/courses");
  const search = page.getByRole("searchbox", { name: "コースを検索" });
  await search.fill("unmatched course");
  await expect(page.getByText("0件のコースを表示")).toBeVisible();
  await expect(page.getByText("条件に一致するコースはありません")).toBeVisible();
  await page.getByRole("button", { name: "検索語をクリア" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(page.getByRole("link", { name: "Introduction to Marine Biology" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test("context panels persist locally and inspector sheets restore keyboard focus", async ({ page }) => {
  await page.setViewportSize({ height: 900, width: 1280 });
  await signIn(page, "alice", "alice-password");
  await page.goto("/courses/101");

  await page.getByRole("button", { name: "文脈パネルを閉じる" }).click();
  await expect(page.getByRole("button", { name: "文脈パネルを開く" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("next-moodle:layout:v2:context:course"))).toBe("collapsed");
  await page.reload();
  await expect(page.getByRole("button", { name: "文脈パネルを開く" })).toBeVisible();
  await page.getByRole("button", { name: "文脈パネルを開く" }).click();

  const accountTrigger = page.getByRole("button", { name: "表示とアカウント設定" });
  await accountTrigger.click();
  const accountMenu = page.getByRole("menu", { name: "表示とアカウント設定" });
  await expect(accountMenu).toBeVisible();
  const accountGeometry = await accountMenu.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { bottom: rect.bottom, left: rect.left, right: rect.right, top: rect.top, width: rect.width };
  });
  expect(accountGeometry.top).toBeGreaterThanOrEqual(0);
  expect(accountGeometry.left).toBeGreaterThanOrEqual(0);
  expect(accountGeometry.right).toBeLessThanOrEqual(1280);
  expect(accountGeometry.bottom).toBeLessThanOrEqual(900);
  expect(accountGeometry.width).toBeGreaterThanOrEqual(300);
  for (const themeName of ["自動", "ライト", "ダーク", "ネオン"]) {
    const themeButton = accountMenu.getByRole("button", { name: themeName });
    await expect(themeButton).toBeVisible();
    expect(await themeButton.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await page.keyboard.press("Escape");

  const inspectorTrigger = page.getByRole("button", { name: "コース情報" });
  await inspectorTrigger.click();
  await expect(page.getByRole("dialog", { name: "コース情報" })).toBeVisible();
  await page.mouse.click(24, 24);
  await expect(page.getByRole("dialog", { name: "コース情報" })).not.toBeVisible();
  await expect(inspectorTrigger).toBeFocused();

  await inspectorTrigger.click();
  await expect(page.getByRole("dialog", { name: "コース情報" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "コース情報" })).not.toBeVisible();
  await expect(inspectorTrigger).toBeFocused();
});

test("message navigation and conversation icons keep their dimensions after a tab round trip", async ({ page }) => {
  await page.setViewportSize({ height: 900, width: 1280 });
  await signIn(page, "alice", "alice-password");
  await page.goto("/messages");

  const primaryNavigation = page.getByRole("navigation", { name: "主要ナビゲーション" });
  const messageNavIcon = primaryNavigation.getByTestId("primary-nav-messages-icon");
  const firstConversationIcon = page.getByTestId("conversation-icon").first();
  await expect(page.getByLabel("1件の未読メッセージ")).toBeVisible();
  await expect(messageNavIcon).toBeVisible();
  await expect(firstConversationIcon).toBeVisible();
  const before = await Promise.all([
    messageNavIcon.evaluate((element) => ({ height: element.clientHeight, width: element.clientWidth })),
    firstConversationIcon.evaluate((element) => ({ height: element.clientHeight, width: element.clientWidth })),
  ]);

  await primaryNavigation.getByRole("link", { name: "通知", exact: true }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await primaryNavigation.getByRole("link", { name: "メッセージ", exact: true }).click();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(firstConversationIcon).toBeVisible();

  const after = await Promise.all([
    messageNavIcon.evaluate((element) => ({ height: element.clientHeight, width: element.clientWidth })),
    firstConversationIcon.evaluate((element) => ({ height: element.clientHeight, width: element.clientWidth })),
  ]);
  expect(after).toEqual(before);

  await page.goto("/messages/1001");
  await expect(page.getByLabel("1件の未読メッセージ")).toHaveCount(0);
  const conversationGeometry = await page.evaluate(() => {
    const context = document.querySelector<HTMLElement>('[data-testid="page-frame-context"]');
    const content = document.querySelector<HTMLElement>('[data-testid="page-frame-content"]');
    const thread = document.querySelector<HTMLElement>('[data-testid="message-thread"]');
    return {
      contextWidth: context?.getBoundingClientRect().width ?? 0,
      contentWidth: content?.getBoundingClientRect().width ?? 0,
      threadWidth: thread?.getBoundingClientRect().width ?? 0,
    };
  });
  expect(conversationGeometry.contextWidth).toBeGreaterThanOrEqual(256);
  expect(conversationGeometry.contentWidth).toBeGreaterThan(conversationGeometry.contextWidth);
  expect(conversationGeometry.threadWidth).toBeGreaterThan(500);
  const scrollGeometry = await page.evaluate(() => {
    const appMain = document.querySelector<HTMLElement>("#main-content");
    const thread = document.querySelector<HTMLElement>('[data-testid="message-thread"]');
    const composer = document.querySelector<HTMLElement>('[data-testid="message-composer"]');
    return {
      appMainClientHeight: appMain?.clientHeight ?? 0,
      appMainScrollHeight: appMain?.scrollHeight ?? 0,
      composerBottom: composer?.getBoundingClientRect().bottom ?? 0,
      threadHeight: thread?.getBoundingClientRect().height ?? 0,
    };
  });
  expect(scrollGeometry.appMainScrollHeight).toBeLessThanOrEqual(scrollGeometry.appMainClientHeight + 1);
  expect(scrollGeometry.threadHeight).toBeLessThanOrEqual(scrollGeometry.appMainClientHeight);
  expect(scrollGeometry.composerBottom).toBeLessThanOrEqual(900);
});

test("a second fixture account cannot see Alice's courses", async ({ page }) => {
  await signIn(page, "bob", "bob-password");

  await page.goto("/courses");
  await expect(
    page.getByRole("main").getByRole("link", { name: "Archives and Public Memory" }),
  ).toBeVisible();
  await expect(page.getByText("Introduction to Marine Biology")).toHaveCount(0);

  const response = await page.goto("/courses/101");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();
});

test("restricted activities return a real forbidden response without leaking content", async ({ page }) => {
  await signIn(page, "alice", "alice-password");

  const response = await page.goto("/activities/9120");
  expect(response?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "アクセスは禁止されています" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("This restricted fixture must never be rendered");
});

test("assignment draft, confirmation, client PDF, and ICS stay usable", async ({ page }) => {
  await signIn(page, "alice", "alice-password");
  await page.goto("/assignments/9101");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; pointer-events: none !important; }" });
  await expect(page.getByText("グループID 14 の共同提出として保存します。")).toBeVisible();
  await expect(page.getByRole("button", { name: "提出を確定", exact: true })).toBeDisabled();
  const chooserReady = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "ファイルを選択", exact: true }).click();
  const chooser = await chooserReady;
  await chooser.setFiles({ buffer: Buffer.from("field notes"), mimeType: "text/plain", name: "notes.txt" });
  await expect(page.getByText("notes.txt")).toBeVisible();
  await expect(page.getByRole("button", { name: "提出を確定", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "提出を確定" }).click();
  await expect(page.getByText("この内容で提出を確定しますか？")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /成果物であることに同意/ })).toBeVisible();
  await page.getByRole("button", { name: "戻る" }).click();

  await page.goto("/tools/pdf");
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  const pdfBytes = await pdf.save();
  await page.locator('input[type="file"][accept*="application/pdf"]').setInputFiles({
    buffer: Buffer.from(pdfBytes), mimeType: "application/pdf", name: "one.pdf",
  });
  await expect(page.getByText("one.pdf")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "PDFをダウンロード" }).click();
  expect((await download).suggestedFilename()).toBe("combined.pdf");

  await page.goto("/calendar");
  const calendarDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: ".ics保存" }).click();
  expect((await calendarDownload).suggestedFilename()).toBe("learning-calendar.ics");
  await page.getByText("予定を追加").click();
  await page.getByLabel("予定名").fill("Review fixture notes");
  await page.getByLabel("開始日時").fill("2026-07-24T18:00");
  await page.getByRole("button", { name: "追加", exact: true }).click();
  await expect(page.getByText("Review fixture notes")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "予定を削除" }).click();
  await expect(page.getByText("Review fixture notes")).toHaveCount(0);
});

test("standard activities remain inside the Editorial Native workspace", async ({ page }) => {
  await signIn(page, "alice", "alice-password");

  await page.goto("/activities/9105");
  await expect(page.getByRole("heading", { name: "小テストを開始" })).toBeVisible();
  await page.getByRole("button", { name: "受験を開始" }).click();
  const answer = page.getByLabel("Answer text · Question 1");
  await expect(answer).toBeVisible();
  await expect(page.getByTestId("quiz-question-meta").locator("small", { hasText: "Marked out of 1.00" })).toBeVisible();
  await answer.fill("Attendance");
  await expect(page.getByText("保存済み")).toBeVisible();
  await page.getByRole("button", { name: "Clear my choice" }).click();
  await expect(answer).toHaveValue("");
  await answer.fill("Attendance");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "回答を提出" }).click();
  await expect(page.getByText("提出済み")).toBeVisible();

  await page.goto("/activities/9106");
  await expect(page.locator("#forum-title")).toBeVisible();
  await page.getByRole("textbox", { name: "返信", exact: true }).fill("Record wind and cloud cover.");
  await page.getByRole("button", { name: "返信を投稿" }).click();
  await expect(page.getByText("Record wind and cloud cover.")).toBeVisible();
  await page.getByRole("button", { name: "既読にする" }).click();
  await expect(page.getByRole("button", { name: "既読にする" })).toHaveCount(0);
  await page.getByRole("button", { name: "購読", exact: true }).click();
  await expect(page.getByRole("button", { name: "購読解除" })).toBeVisible();

  await page.goto("/activities/9107");
  await page.getByText("Tidal marsh").click();
  await page.getByRole("button", { name: "回答を送信" }).click();
  await expect(page.getByText("回答を更新")).toBeVisible();

  await page.goto("/activities/9108");
  await expect(page.locator("#glossary-title")).toBeVisible();
  await page.getByText("用語を追加").click();
  await page.getByRole("textbox", { name: "用語" }).fill("Quadrat");
  await page.getByRole("textbox", { name: "説明" }).fill("A fixed sampling frame.");
  await page.getByRole("button", { name: "用語を保存" }).click();
  await expect(page.getByText("Quadrat")).toBeVisible();

  await page.goto("/activities/9109");
  await expect(page.locator("#wiki-title")).toBeVisible();
  await page.getByRole("button", { name: "編集" }).click();
  const wikiEditor = page.getByLabel("Field protocolの本文");
  await wikiEditor.fill("Record location, weather, and salinity.");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("Record location, weather, and salinity.")).toBeVisible();

  await page.goto("/activities/9110");
  await expect(page.locator("#feedback-title")).toBeVisible();
  await page.getByRole("button", { name: "回答を開始" }).click();
  await page.getByRole("textbox", { name: "What worked well? *" }).fill("The checklist kept observations consistent.");
  await page.getByText("Tidal marsh").click();
  await page.getByRole("button", { name: "回答を送信" }).click();
  await expect(page.getByText("回答はMoodleへ保存されました。")).toBeVisible();

  await page.goto("/activities/9111");
  await expect(page.locator("#lesson-title")).toBeVisible();
  await page.getByRole("button", { name: "レッスンを開始" }).click();
  await page.getByText("Location").click();
  await page.getByRole("button", { name: "回答して次へ" }).click();
  await expect(page.getByText("学習結果はMoodleへ保存されています。")).toBeVisible();

  await page.goto("/activities/9112");
  await expect(page.locator("#database-title")).toBeVisible();
  await page.getByText("レコードを追加").click();
  await page.getByLabel("Label *").fill("Quadrat 4");
  await page.getByLabel("Notes").fill("Three species recorded at low tide.");
  await page.getByRole("button", { name: "レコードを保存" }).click();
  await expect(page.getByText("Quadrat 4")).toBeVisible();

  await page.goto("/activities/9113");
  await expect(page.locator("#workshop-title")).toBeVisible();
  await page.getByLabel("タイトル").fill("Field comparison");
  await page.getByLabel("提出内容").fill("The upper zone contained fewer visible species.");
  await page.getByRole("button", { name: "提出を保存" }).click();
  await expect(page.getByLabel("タイトル")).toHaveValue("Field comparison");

  await page.goto("/activities/9114");
  await expect(page.getByTestId("html-activity-workspace")).toBeVisible();
  await expect(page.getByRole("heading", { name: "SCORM learning content" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);

  await page.goto("/activities/9115");
  await expect(page.getByTestId("html-activity-workspace")).toBeVisible();
  await expect(page.getByRole("heading", { name: "H5PACTIVITY learning content" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);

  await page.goto("/activities/9116");
  await expect(page.getByTestId("html-activity-workspace")).toBeVisible();
  await expect(page.getByRole("heading", { name: "LTI learning content" })).toBeVisible();

  await page.goto("/activities/9117");
  await expect(page.getByTestId("html-activity-workspace")).toBeVisible();
  await expect(page.getByRole("heading", { name: "BIGBLUEBUTTONBN learning content" })).toBeVisible();
});

test("quiz attempts scroll through the application main region on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ height: 667, width: 375 });
  await signIn(page, "alice", "alice-password");

  await page.goto("/activities/9105");
  await page.getByRole("button", { name: "受験を開始" }).click();
  await expect(page.getByLabel("Answer text · Question 1")).toBeVisible();

  const main = page.locator("#main-content");
  await expect.poll(async () => main.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await main.hover();
  await page.mouse.wheel(0, 640);
  await expect.poll(async () => main.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "回答を提出" })).toBeVisible();
});

test("API 非対応 Questionnaire is parsed, submitted, and reported inside the workspace", async ({ page }) => {
  await signIn(page, "alice", "alice-password");

  await page.goto("/activities/9198");
  await expect(page.getByTestId("html-activity-workspace")).toBeVisible();
  await page.getByRole("radio", { name: "はい" }).check();
  await page.getByRole("textbox", { name: "連絡事項" }).fill("防寒具を準備しました。");
  await page.getByRole("button", { name: "回答を送信" }).click();
  await expect(page.getByRole("heading", { name: "回答内容を確認" })).toBeVisible();
  await page.getByRole("button", { name: "この内容で確定" }).click();
  await expect(page.getByRole("heading", { name: "提出した回答" })).toBeVisible();

  await page.getByRole("button", { name: "移動・検索" }).click();
  await page.getByLabel("検索語").fill("http://127.0.0.1:28765/mod/questionnaire/view.php?id=9198");
  await expect(page.getByRole("option", { name: /Moodleの活動を開く/ })).toBeVisible();
  await page.getByRole("option", { name: /Moodleの活動を開く/ }).click();
  await expect(page).toHaveURL(/\/activities\/9198$/);

  await page.goto("/messages/new?courseId=101");
  await expect(page.getByRole("heading", { name: "新しいメッセージ" })).toBeVisible();
  await expect(page.getByLabel("送信先")).toContainText("Aoi Mentor");
  await page.getByRole("textbox", { name: "メッセージ" }).fill("Could you confirm the observation meeting time?");
  await page.getByRole("button", { name: "送信内容を確認" }).click();
  await expect(page.getByRole("heading", { name: "送信前の確認" })).toBeVisible();
  await page.getByRole("button", { name: "送信を確定" }).click();
  await expect(page).toHaveURL(/\/messages\/1001$/);
  await expect(page.getByText("The next study session starts at 16:00.", { exact: true })).toBeVisible();
  await expect(page.getByTestId("message-thread")).not.toContainText("<p>");
  const sentMessage = page.getByRole("main").getByTestId("message-thread-scroll").locator("ol li[data-own='true'] p");
  await expect(sentMessage).toContainText("Could you confirm the observation meeting time?");
  await page.getByRole("textbox", { name: "メッセージ" }).fill("Thanks, I will be there.");
  await page.getByRole("button", { name: "送信" }).click();
  await expect(page.getByRole("main").getByTestId("message-thread-scroll")).toContainText("Thanks, I will be there.");
  await expect(page.getByText("⌘ / Ctrl + Enterで送信", { exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Aoi Mentor");
});

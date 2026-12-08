const assert = require("node:assert/strict");
const { test } = require("node:test");
const { chromium } = require("playwright-core");

// Start the isolated Expo server as described in docs/AUTHENTICATION.md.
const origin = "http://localhost:8097";
const api = "http://127.0.0.1:54399";
const user = {
  id: "00000000-0000-4000-8000-000000000042",
  aud: "authenticated",
  role: "authenticated",
  email: "navigation@example.invalid",
  identities: [],
  app_metadata: {},
  user_metadata: {},
};

async function mockSupabase(page, additionalRecipes = []) {
  let confirmEmail = true;
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = { sub: user.id, role: user.role, exp: Math.floor(Date.now() / 1000) + 3600 };
  const session = {
    access_token: [encode({ alg: "HS256", typ: "JWT" }), encode(claims), "mock"].join("."),
    refresh_token: "test-refresh",
    token_type: "bearer",
    expires_in: 3600,
    user,
  };
  const recipe = {
    id: "1", titulli: "Test recipe", koha_minuta: 10, perberesit: ["Vezë", "Tahini"], hapat: ["Test step"],
  };
  const recipes = [recipe, ...additionalRecipes];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== api) return route.abort();
    switch (url.pathname) {
      case "/auth/v1/signup": return route.fulfill({ json: confirmEmail ? user : session });
      case "/auth/v1/token": return route.fulfill({ json: session });
      case "/auth/v1/logout": return route.fulfill({ json: {} });
      case "/auth/v1/user": return route.fulfill({ json: user });
      case "/rest/v1/recetat": {
        const id = url.searchParams.get("id");
        return route.fulfill({ json: id ? recipes.find(row => `eq.${row.id}` === id) : recipes });
      }
      default: throw new Error("Unexpected test endpoint " + url.pathname);
    }
  });
  return { allowImmediateSignup() { confirmEmail = false; } };
}

test("one header Back from Account reaches Recipes", async t => {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: "sq-AL", viewport: { width: 390, height: 850 } });
  const auth = await mockSupabase(page);
  const button = name => page.getByRole("button", { name, exact: true }).filter({ visible: true });
  const press = name => button(name).click();
  const at = path => page.waitForFunction(path => location.pathname === path, path);
  const open = path => page.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 90000 });
  const headerBack = () => page.locator('[aria-label*="back" i]').filter({ visible: true }).first().click();

  async function openAccount() {
    await press("Llogaria");
    await at("/llogaria");
  }
  async function submit(registration = false) {
    await page.getByPlaceholder("emri@shembull.com").fill(user.email);
    for (const input of await page.locator('input[type="password"]:visible').all()) {
      await input.fill("only-a-test-password");
    }
    await press(registration ? "Regjistrohu" : "Kyçu");
  }
  async function profile() {
    await at("/llogaria");
    await button("Dil nga llogaria").waitFor();
  }
  async function recipes() {
    await at("/recetat");
    await button("+ Shto një recetë").waitFor();
  }
  async function backToRecipes() {
    await headerBack();
    await recipes();
  }
  async function logout() {
    await press("Dil nga llogaria");
    await button("Regjistrohu").waitFor();
  }

  await t.test("guest preferences update in place, survive restart and preserve Account back", async () => {
    await open("/");
    await openAccount();
    await press("Cilësimet");
    await at("/cilesimet");
    const radio = name => page.getByRole("radio", { name, exact: true });
    const theme = value => page.waitForFunction(v => document.documentElement.style.colorScheme === v, value);
    await radio("English").click();
    await page.getByRole("heading", { name: "Settings", exact: true }).waitFor();
    await page.emulateMedia({ colorScheme: "light" });
    await radio("Dark").click();
    await theme("dark");
    await headerBack();
    await at("/llogaria");
    await button("Settings").waitFor();
    await headerBack();
    await at("/recetat");
    await button("+ Add a recipe").waitFor();
    await open("/cilesimet");
    await radio("Dark").waitFor();
    assert.equal(await radio("Dark").getAttribute("aria-checked"), "true");
    await theme("dark");
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await radio("Light").click();
    await theme("light");
    await radio("System").click();
    await theme("dark");
    await page.emulateMedia({ colorScheme: "light" });
    await theme("light");
    await radio("Shqip").click();
    await page.getByRole("heading", { name: "Cilësimet", exact: true }).waitFor();
  });

  await t.test("English fridge selection matches source content and survives a visit to Settings", async () => {
    const english = await browser.newPage({ locale: "en-US", viewport: { width: 320, height: 700 } });
    try {
      await mockSupabase(english);
      await english.goto(origin);
      const eggs = english.getByRole("checkbox", { name: "eggs", exact: true });
      await eggs.click();
      await english.getByText("1 ingredient selected", { exact: true }).waitFor();
      await english.getByRole("button", { name: "Account", exact: true }).click();
      await english.getByRole("button", { name: "Settings", exact: true }).click();
      await english.emulateMedia({ reducedMotion: "reduce" });
      const dark = english.getByRole("radio", { name: "Dark", exact: true });
      await dark.click();
      await english.waitForFunction(() => {
        const box = document.querySelector('[role="radio"][aria-label="Dark"]')?.firstElementChild;
        return box && getComputedStyle(box).transitionDuration === "0s";
      });
      await english.getByRole("tab", { name: "Fridge", exact: true }).click();
      assert.equal(await eggs.getAttribute("aria-checked"), "true");
      await english.waitForFunction(() => {
        const box = document.querySelector('[role="checkbox"][aria-label="eggs"]')?.firstElementChild;
        return box && getComputedStyle(box).transitionDuration.split(", ").every(value => value === "0s")
          && document.documentElement.style.colorScheme === "dark";
      });
      const liveCount = english.locator('[aria-live="polite"]').filter({ hasText: "1 ingredient selected" });
      await liveCount.waitFor();
      await english.getByRole("button", { name: /See recipes/ }).click();
      await english.getByRole("link", { name: /Test recipe/ }).click();
      await english.getByText("Vezë", { exact: true }).waitFor();
      await english.getByText("Test step", { exact: true }).waitFor();
      await english.getByRole("heading", { name: "Ingredients" }).waitFor();
    } finally {
      await english.close();
    }
  });

  await t.test("fridge search, filter, manual entry, removal and custom recipe matching", async () => {
    const fridge = await browser.newPage({ locale: "en-US", viewport: { width: 390, height: 844 } });
    try {
      await mockSupabase(fridge);
      await fridge.goto(origin);
      const search = fridge.getByRole("textbox", { name: "Search ingredients" });
      const findRecipes = fridge.getByRole("button", { name: /See recipes/ });
      const addManually = fridge.getByRole("button", { name: "Add manually" });
      await search.waitFor();
      assert.equal(await findRecipes.isDisabled(), true);
      await search.fill("speca te embel");
      const peppers = fridge.getByRole("checkbox", { name: "peppers", exact: true });
      await peppers.click();
      assert.equal(await peppers.getAttribute("aria-checked"), "true");
      await fridge.getByRole("button", { name: "Remove peppers" }).click();
      assert.equal(await peppers.getAttribute("aria-checked"), "false");
      await fridge.getByRole("button", { name: "Clear ingredient search" }).click();
      const dairy = fridge.getByRole("button", { name: "Dairy & eggs", exact: true });
      await dairy.click();
      assert.equal(await dairy.getAttribute("aria-pressed"), "true");
      assert.equal(await fridge.getByRole("checkbox", { name: "chicken", exact: true }).count(), 0);
      await fridge.getByRole("button", { name: "All", exact: true }).click();
      await search.fill("tahini");
      await fridge.getByText("No ingredients match your search.", { exact: true }).waitFor();
      await addManually.click();
      const input = fridge.getByRole("textbox", { name: "Ingredient name" });
      assert.equal(await input.inputValue(), "tahini");
      await input.fill("Tahini");
      await fridge.getByRole("button", { name: "Add ingredient", exact: true }).click();
      await fridge.getByText("1 ingredient selected", { exact: true }).waitFor();
      const tahini = fridge.getByRole("checkbox", { name: "Tahini", exact: true });
      assert.equal(await tahini.getAttribute("aria-checked"), "true");
      await addManually.click();
      await input.fill("TAHINI");
      await input.press("Enter");
      await fridge.getByText("1 ingredient selected", { exact: true }).waitFor();
      assert.equal(await tahini.count(), 1);
      await findRecipes.click();
      await fridge.getByRole("link", { name: /Test recipe/ }).click();
      await fridge.waitForURL(url => url.pathname === "/artikull/1");
      await fridge.getByText("Test step", { exact: true }).waitFor();
      await fridge.getByText("Tahini", { exact: true }).filter({ visible: true }).waitFor();
    } finally {
      await fridge.close();
    }
  });

  await t.test("guest kitchen drafts, saving, language, appearance, restart and confirmed clearing", async () => {
    const kitchen = await browser.newPage({ locale: "en-US", viewport: { width: 390, height: 844 } });
    try {
      await mockSupabase(kitchen);
      await kitchen.goto(origin, { waitUntil: "domcontentloaded", timeout: 90000 });
      await kitchen.getByRole("button", { name: "Account", exact: true }).click();
      await kitchen.getByRole("button", { name: "Settings", exact: true }).click();
      await kitchen.getByRole("link", { name: "My Kitchen", exact: true }).click();
      await kitchen.waitForURL("**/kuzhina-ime");
      await kitchen.getByText("Kitchen not set up yet.").waitFor();
      const oven = kitchen.getByRole("checkbox", { name: "Oven", exact: true });
      const toaster = kitchen.getByRole("checkbox", { name: "Toaster", exact: true });
      assert.equal(await kitchen.getByRole("checkbox").count(), 12);
      await oven.click();
      await toaster.click();
      await kitchen.getByText("2 items selected", { exact: true }).waitFor();
      await toaster.click();
      await kitchen.getByText("1 item selected", { exact: true }).waitFor();
      await kitchen.reload({ waitUntil: "domcontentloaded" });
      await kitchen.getByText("Kitchen not set up yet.").waitFor();
      assert.equal(await oven.getAttribute("aria-checked"), "false");
      await oven.click();
      await kitchen.getByRole("button", { name: "Save equipment", exact: true }).click();
      await kitchen.getByText("Kitchen saved.", { exact: true }).waitFor();
      await kitchen.reload({ waitUntil: "domcontentloaded" });
      await kitchen.getByText("Saved on this device.", { exact: true }).waitFor();
      assert.equal(await oven.getAttribute("aria-checked"), "true");

      await kitchen.goto(origin + "/cilesimet", { waitUntil: "domcontentloaded" });
      await kitchen.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      await kitchen.getByRole("radio", { name: "Dark", exact: true }).click();
      await kitchen.getByRole("radio", { name: "Shqip", exact: true }).click();
      await kitchen.getByRole("link", { name: "Kuzhina ime", exact: true }).click();
      const furra = kitchen.getByRole("checkbox", { name: "Furrë", exact: true });
      await furra.waitFor();
      assert.equal(await furra.getAttribute("aria-checked"), "true");
      await kitchen.waitForFunction(() => {
        const card = document.querySelector('[role="checkbox"][aria-label="Furrë"]')?.firstElementChild;
        return card && getComputedStyle(card).transitionDuration.split(", ").every(value => value === "0s")
          && document.documentElement.style.colorScheme === "dark";
      });

      const clear = kitchen.getByRole("button", { name: "Pastro të gjitha", exact: true });
      kitchen.once("dialog", dialog => dialog.dismiss());
      await clear.click();
      assert.equal(await furra.getAttribute("aria-checked"), "true");
      await furra.click();
      kitchen.once("dialog", dialog => dialog.dismiss());
      await kitchen.getByRole("button", { name: "Ruaj pajisjet", exact: true }).click();
      assert.equal(await kitchen.evaluate(() => localStorage.getItem("frigochef.equipment.v1")), '["oven"]');
      kitchen.once("dialog", dialog => dialog.accept());
      await clear.click();
      await kitchen.getByText("Kuzhina u ruajt.", { exact: true }).waitFor();
      await kitchen.reload({ waitUntil: "domcontentloaded" });
      await kitchen.getByText("Ruajtur pa pajisje.", { exact: true }).waitFor();
      assert.equal(await furra.getAttribute("aria-checked"), "false");
    } finally {
      await kitchen.close();
    }
  });

  await t.test("smart inventory persists locations and custom groceries without filling the Visual Fridge", async () => {
    const inventory = await browser.newPage({ locale: "en-US", viewport: { width: 390, height: 844 } });
    const action = name => inventory.getByRole("button", { name, exact: typeof name === "string" });
    const location = name => action(new RegExp("^" + name + ","));
    try {
      await mockSupabase(inventory);
      await inventory.goto(origin, { waitUntil: "domcontentloaded", timeout: 90000 });
      await inventory.getByRole("link", { name: "My Inventory", exact: true }).click();
      await inventory.getByText("Nothing stored here yet.", { exact: true }).waitFor();
      await action("Add groceries").click();
      await inventory.getByRole("textbox", { name: "Search ingredients" }).fill("veze");
      const eggs = inventory.getByRole("checkbox", { name: "eggs", exact: true });
      await eggs.click();
      assert.equal(await eggs.getAttribute("aria-checked"), "true");
      await location("Freezer").click();
      await eggs.click();
      await action("Add manually").click();
      const manual = inventory.getByRole("textbox", { name: "Ingredient name" });
      await manual.fill("Tahini");
      await action("Add ingredient").click();
      await action("Add manually").click();
      await manual.fill("TAHINI");
      await inventory.getByText("Already in this location.").waitFor();
      assert.equal(await action("Add ingredient").isDisabled(), true);
      await action("Cancel").click();
      await action("Done adding").click();
      await action("Move eggs").click();
      await action("Move to Pantry").click();
      await location("Pantry").click();
      await action("Move eggs").click();
      await action("Move to Refrigerator").click();
      await inventory.getByText("2 items in inventory", { exact: true }).waitFor();
      await action("Save changes").click();
      await inventory.getByText("Inventory saved.", { exact: true }).waitFor();
      await inventory.reload({ waitUntil: "domcontentloaded" });
      await action("Remove eggs").waitFor();
      await location("Freezer").click();
      await action("Remove Tahini").click();
      await inventory.getByText("1 item in inventory", { exact: true }).waitFor();
      await action("Add groceries").click();
      await action("Add manually").click();
      await manual.fill("Tahini");
      await action("Add ingredient").click();
      await action("Done adding").click();
      await action("Save changes").click();
      await inventory.getByText("Inventory saved.", { exact: true }).waitFor();
      await action("Find recipes with saved groceries").click();
      await inventory.getByRole("link", { name: /Test recipe/ }).waitFor();
      const back = () => inventory.locator('[aria-label*="back" i]').filter({ visible: true }).first().click();
      await back();
      await inventory.waitForURL("**/inventari-im");
      await back();
      await inventory.waitForURL(origin + "/");
      await inventory.getByText("Select at least one ingredient.", { exact: true }).waitFor({ timeout: 5000 });
      await inventory.getByRole("link", { name: "My Inventory", exact: true }).click();
      await inventory.getByText("2 items in inventory", { exact: true }).waitFor();

      await inventory.goto(origin + "/cilesimet", { waitUntil: "domcontentloaded" });
      await inventory.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      await inventory.getByRole("radio", { name: "Dark", exact: true }).click();
      await inventory.getByRole("radio", { name: "Shqip", exact: true }).click();
      await inventory.goto(origin, { waitUntil: "domcontentloaded" });
      await inventory.getByRole("link", { name: "Inventari im", exact: true }).click();
      await action("Hiq vezë").waitFor();
      await inventory.waitForFunction(() => document.documentElement.style.colorScheme === "dark");
      const clear = action("Pastro inventarin");
      inventory.once("dialog", dialog => dialog.dismiss());
      await clear.click();
      await action("Hiq vezë").waitFor();
      inventory.once("dialog", dialog => dialog.accept());
      await clear.click();
      await inventory.getByText("0 artikuj në inventar", { exact: true }).waitFor();
      await action("Ruaj ndryshimet").click();
      await inventory.getByText("Inventari u ruajt.", { exact: true }).waitFor();
      await inventory.reload({ waitUntil: "domcontentloaded" });
      await inventory.getByText("0 artikuj në inventar", { exact: true }).waitFor();
    } finally {
      await inventory.close();
    }
  });

  await t.test("inventory omelette search drops to 5 of 6 only after the last saved eggs are removed", async scenario => {
    const inventory = await browser.newPage({ locale: "en-US", viewport: { width: 390, height: 844 } });
    scenario.after(() => inventory.close());
    inventory.setDefaultTimeout(12000);
    await mockSupabase(inventory, [{
      id: "2", titulli: "Omëletë me djathë", koha_minuta: 12,
      perberesit: ["Vezë", "Djathë i bardhë", "Qumësht", "Gjalpë", "Piper i zi", "Qepë"], hapat: [],
    }]);
    const action = name => inventory.getByRole("button", { name, exact: typeof name === "string" });
    const text = value => inventory.getByText(value, { exact: true });
    const recipe = score => inventory.getByRole("link", { name: new RegExp(`^Omëletë me djathë, .*you have ${score} of 6`) });
    const search = action("Find recipes with saved groceries");
    async function backTo(path) {
      await inventory.locator('[aria-label$=", back" i]').filter({ visible: true }).first().click();
      await inventory.waitForURL(url => url.pathname === path);
    }
    const openInventory = () => inventory.getByRole("link", { name: "My Inventory", exact: true }).click();
    const save = async () => {
      await action("Save changes").click();
      await text("Inventory saved.").waitFor();
    };
    async function choose(name) {
      await inventory.getByRole("textbox", { name: "Search ingredients" }).fill(name);
      await inventory.getByRole("checkbox", { name, exact: true }).click();
    }

    await inventory.goto(origin, { waitUntil: "domcontentloaded", timeout: 90000 });
    await choose("tomatoes"); // A preexisting manual choice must survive inventory searches.
    await openInventory();
    await action("Add groceries").click();
    for (const name of ["eggs", "white cheese", "milk", "butter", "black pepper", "onions"]) await choose(name);
    await action(/^Freezer,/).click();
    await choose("eggs");
    await action("Add manually").click();
    await inventory.getByRole("textbox", { name: "Ingredient name" }).fill("Tahini");
    await action("Add ingredient").click();
    await action("Done adding").click();
    await save();

    await search.click();
    await recipe(6).click();
    await inventory.getByLabel("Vezë, available", { exact: true }).waitFor();
    await backTo("/lista");
    await recipe(6).waitFor();
    await backTo("/inventari-im");
    await action("Remove eggs").click(); // One copy remains in the refrigerator.
    await save();
    await search.click();
    await recipe(6).waitFor();
    await backTo("/inventari-im");

    await action(/^Refrigerator,/).click();
    await action("Remove eggs").click();
    assert.equal(await search.isDisabled(), true, "a dirty draft cannot start a search");
    await inventory.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "frigochef.inventory.v1") {
          Storage.prototype.setItem = setItem;
          throw new Error("Synthetic inventory write failure");
        }
        return setItem.call(this, key, value);
      };
    });
    await action("Save changes").click();
    await text("Your changes could not be saved. Try again.").waitFor();
    assert.equal(await search.isDisabled(), true, "a failed save cannot start a search");
    const stored = () => inventory.evaluate(() => JSON.parse(localStorage.getItem("frigochef.inventory.v1")).entries);
    assert.equal((await stored()).filter(row => row.id === "egg").length, 1);
    await save();
    await search.click();
    await recipe(5).click({ timeout: 5000 });
    await inventory.getByLabel("Vezë, missing", { exact: true }).waitFor();
    await backTo("/lista");
    await recipe(5).waitFor();
    await inventory.getByRole("link", { name: /Test recipe, .*you have 1 of 2.*Missing: Vezë/ }).click();
    await inventory.getByLabel("Tahini, available", { exact: true }).waitFor();
    await backTo("/lista");
    await backTo("/inventari-im");
    await search.click();
    await recipe(5).waitFor();
    await backTo("/inventari-im");
    await backTo("/");

    await text("1 ingredient selected").waitFor();
    assert.equal(await inventory.getByRole("checkbox", { name: "tomatoes", exact: true }).getAttribute("aria-checked"), "true");
    const savedGroceries = await stored();
    await choose("eggs");
    await action(/See recipes/).click();
    await recipe(1).click();
    await inventory.getByLabel("Vezë, available", { exact: true }).waitFor();
    await backTo("/lista");
    await backTo("/");
    assert.deepEqual(await stored(), savedGroceries);

    await openInventory();
    await search.click();
    await recipe(5).click();
    await inventory.getByLabel("Vezë, missing", { exact: true }).waitFor();
    const detailParams = new URL(inventory.url()).searchParams;
    assert.deepEqual([...detailParams.keys()], ["search"]);
    assert.doesNotMatch(detailParams.get("search"), /Tahini|custom:/i);
    await backTo("/lista");
    await backTo("/inventari-im");
    inventory.once("dialog", dialog => dialog.accept());
    await action("Clear inventory").click();
    await save();
    assert.equal(await search.isDisabled(), true, "an empty saved inventory cannot reuse the last search");
    await backTo("/");
    await text("2 ingredients selected").waitFor();
    // Ordinary browsing stays neutral even after both types of search.
    await inventory.getByRole("tab", { name: "Recipes", exact: true }).click();
    await inventory.getByRole("link", { name: /^Omëletë me djathë,/ }).click();
    await inventory.getByLabel("Vezë", { exact: true }).waitFor();
    assert.equal(await inventory.getByLabel("Vezë, available", { exact: true }).count(), 0);
  });

  await t.test("active search stays intact through Settings and expired URLs do not restore ingredients", async scenario => {
    const inventory = await browser.newPage({ locale: "en-US", viewport: { width: 390, height: 844 } });
    scenario.after(() => inventory.close());
    inventory.setDefaultTimeout(12000);
    await mockSupabase(inventory);
    await inventory.addInitScript(() => {
      localStorage.setItem("frigochef.inventory.v1", JSON.stringify({
        version: 1, entries: [{ id: "egg", vendi: "refrigerator" }],
      }));
    });
    const button = name => inventory.getByRole("button", { name, exact: true }).filter({ visible: true });
    await inventory.goto(origin, { waitUntil: "domcontentloaded", timeout: 90000 });
    await inventory.getByRole("link", { name: "My Inventory", exact: true }).click();
    await button("Find recipes with saved groceries").click();
    await inventory.getByRole("link", { name: /Test recipe, .*you have 1 of 2/ }).waitFor();
    const resultsUrl = inventory.url();
    await inventory.getByRole("tab", { name: "Recipes", exact: true }).click();
    await button("Account").click();
    await button("Settings").click();
    await inventory.getByRole("radio", { name: "Dark", exact: true }).click();
    await inventory.getByRole("radio", { name: "Shqip", exact: true }).click();
    await inventory.getByRole("tab", { name: "Frigoriferi", exact: true }).click();
    await inventory.getByText(/^Me 1 ushqim të ruajtur/).waitFor();
    await inventory.waitForFunction(() => document.documentElement.style.colorScheme === "dark");
    await inventory.getByRole("link", { name: /Test recipe, .*ke 1 nga 2/ }).click();
    await inventory.getByLabel("Tahini, mungon", { exact: true }).waitFor();

    await inventory.goto(resultsUrl, { waitUntil: "domcontentloaded" });
    await inventory.getByText("Nis një kërkim të ri nga Frigoriferi ose Inventari im.", { exact: true }).waitFor();
    assert.equal(await inventory.getByRole("link", { name: /Test recipe/ }).count(), 0);
  });

  await t.test("login from the refrigerator", async () => {
    await open("/");
    await openAccount();
    await press("Kyçu");
    await submit();
    await profile();
    await backToRecipes();
    await page.getByRole("tab", { name: "Frigoriferi", exact: true }).click();
    await page.getByRole("textbox", { name: "Kërko përbërës" }).fill("eggs");
    await page.getByRole("checkbox", { name: "vezë", exact: true }).click();
    await page.getByRole("button", { name: /Shiko recetat/ }).click();
    await page.getByRole("link", { name: /Test recipe/ }).waitFor();
    await headerBack();
    await at("/");
    await page.getByRole("link", { name: "Inventari im", exact: true }).click();
    await page.getByText("Ende nuk ka ushqime këtu.", { exact: true }).waitFor();
    await headerBack();
    await at("/");
    await page.getByRole("tab", { name: "Recetat", exact: true }).click();
    await recipes();
    await openAccount();
    await press("Cilësimet");
    await page.getByRole("link", { name: "Kuzhina ime", exact: true }).click();
    await page.getByRole("checkbox", { name: "Furrë", exact: true }).waitFor();
    await headerBack();
    await at("/cilesimet");
    await headerBack();
    await at("/llogaria");
    await backToRecipes();
  });
  await t.test("repeated signed-in visits from Recipes", async () => {
    for (let i = 0; i < 2; i++) {
      await openAccount();
      await profile();
      await backToRecipes();
    }
  });
  await t.test("logout changes Account to its guest view", async () => {
    await openAccount();
    await logout();
    await backToRecipes();
  });
  await t.test("registration with email confirmation then password login", async () => {
    await openAccount();
    await press("Regjistrohu");
    await submit(true);
    await page.getByText("Kontrollo email-in", { exact: true }).waitFor();
    await press("Kyçu");
    await submit();
    await profile();
    await backToRecipes();
  });
  await t.test("registration returning an immediate session", async () => {
    await openAccount();
    await logout();
    auth.allowImmediateSignup();
    await press("Regjistrohu");
    await submit(true);
    await profile();
    await backToRecipes();
  });
  await t.test("entry from the refrigerator with a recipe detail still open", async () => {
    await page.getByRole("link", { name: /Test recipe/ }).click();
    await at("/artikull/1");
    await page.getByText("Frigoriferi", { exact: true }).filter({ visible: true }).click();
    await at("/");
    await openAccount();
    await profile();
    await backToRecipes();
  });
  await t.test("direct Account link with a restored session", async () => {
    await open("/llogaria");
    await profile();
    await backToRecipes();
  });
  await t.test("guest Add resumes at the editor after login", async () => {
    await openAccount();
    await logout();
    await backToRecipes();
    await press("+ Shto një recetë");
    await at("/kycu");
    await submit();
    await at("/shto");
    await press("Anulo");
    await recipes();
  });
  await t.test("direct login without Account in history or an allowed return target", async () => {
    await openAccount();
    await logout();
    await open("/kycu?pas=untrusted");
    await submit();
    await profile();
    await backToRecipes();
  });
  await t.test("guests can cancel a form or go straight to Recipes", async () => {
    await openAccount();
    await logout();
    await press("Kyçu");
    await at("/kycu");
    await headerBack();
    await at("/llogaria");
    await press("Regjistrohu");
    await press("Vazhdo me recetat");
    await recipes();
  });
});

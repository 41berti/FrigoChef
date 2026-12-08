# Smart Inventory

Open **Fridge → My Inventory** as a guest or while signed in. The refrigerator, freezer, and pantry cards show the number of groceries in each location. **Add groceries** opens the same bilingual catalog and category filters used by the Visual Fridge. Changes belong to the current draft until **Save changes** succeeds. Confirm **Clear inventory** to empty the draft, then save the change. [Inventory screen](../projekti-im/src/app/%28frigoriferi%29/inventari-im.tsx) · [Catalog](INGREDIENT-CATALOG.md)

## Data contract

AsyncStorage key `frigochef.inventory.v1` holds this versioned shape:

```json
{
  "version": 1,
  "entries": [
    { "id": "egg", "vendi": "refrigerator" },
    { "id": "egg", "vendi": "freezer" },
    { "id": "custom:tahini", "emri": "Tahini", "vendi": "pantry" }
  ]
}
```

`vendi` is the physical location. Food categories still belong to the ingredient catalog. The location and ingredient ID together identify an entry. Moving a grocery to a location that already contains it keeps the destination row and removes the source row. This release tracks presence. Each ID has at most one entry per location.

`perberesNgaTeksti()` resolves exact Albanian or English catalog names and aliases before creating a custom ID. Custom entries preserve the original trimmed display label and use a normalized `custom:` key compatible with recipe matching. Input is limited to 40 characters and rejects control and bidirectional override characters. A custom entry and its case or accent variant share the same key. Catalog labels follow the current app language. [Inventory operations](../projekti-im/src/data/inventari.ts)

## Restoration and writes

`merrInventarin()` waits for queued writes and validates the stored snapshot. A missing record opens empty. A partially readable record opens with the valid rows and a recovery message. A malformed document, unknown schema version, or nonempty list with zero valid rows shows a load error and Retry. Reading never rewrites storage.

`ruajInventarin()` snapshots the draft and writes in submission order using the shared preference queue. A failed write leaves the draft available for retry and keeps the previous saved snapshot in the interface. The next write can proceed. An in-flight save blocks duplicate submissions. The adapter exposes explicit read and write functions so a future sync design can change how snapshots are loaded or committed.

The inventory is device-local and shared by accounts using that device. It contains grocery labels, so treat it as user data even though the record has no account IDs or credentials. The web storage boundary is the current browser origin. [Storage adapter](../projekti-im/src/data/ruajtjaEInventarit.ts)

## Recipe matching and future scanner handoff

**Find recipes with saved groceries** starts a fresh search from the latest confirmed save. `perberesitPerReceta()` combines locations by ID, so an ingredient stays available until its last saved entry is removed. The search action is disabled while a draft needs saving, a save is in progress, or there are no saved groceries. A failed save leaves the draft available to retry. [Inventory action](../projekti-im/src/app/%28frigoriferi%29/inventari-im.tsx)

The Visual Fridge owns its manual selection. Starting a search copies IDs from the chosen source into a separate, in-memory snapshot scoped to the Fridge stack. The results route and the detail route carry the same search reference. The current snapshot remains available when returning from detail to results or visiting another tab. A new search replaces it. URLs carry only the reference, keeping grocery labels and IDs out of browser history. Reopening a results link after a reload prompts a new search. Recipe details opened from ordinary browsing show a neutral ingredient list. Recipe searches never write to the manual selection or to saved inventory. [Search context](../projekti-im/src/gjendja/kerkimi-i-recetave.tsx) · [Results](../projekti-im/src/app/%28frigoriferi%29/lista.tsx)

A future scanner can look up exact labels with `gjejPerberesin()` and give the user a review list before entering any validated IDs in a chosen location. Unknown or ambiguous labels should stay pending until the user confirms a catalog item or enters a custom name. Use `shtoNeInventar()` on a draft and require an explicit save. A photograph supplies candidate labels. Quantities, freshness, expiration, and allergen safety require separate evidence. A future recommendation service can start from the confirmed snapshot returned by `merrInventarin()`.

## Verification

On December 8, 2026, Expo lint, TypeScript, 27 Node tests, 17 Chrome scenarios, and the web, iOS, and Android exports passed. The Chrome scenarios used synthetic Auth and recipe responses. They reproduced both reported failures against the original build and verified the correction against a fresh export. [Browser regressions](../projekti-im/tests/account-navigation.browser.cjs)

Albert's initial PR review on an iPhone 14 Pro confirmed guest and authenticated inventory access, bilingual search and filtering, duplicate prevention, moves, custom groceries, counts, persistence after closing Expo Go, clear confirmation, Dark appearance, 135% text, Reduce Motion, and haptics. It also found the stale matching and manual selection bugs addressed by this correction. Focused iPhone retesting and full VoiceOver navigation are pending.

- As a guest and then signed in, open My Inventory from Fridge and check each location and count.
- Search for an Albanian alias while using English, add a catalog ingredient to two locations, then move one entry into the other location. Check that the destination has one row.
- Add a custom label, try a case or accent variant, move it, and remove it. Save and restart Expo Go. Confirm only saved changes survived.
- Select an ingredient manually before opening My Inventory. Save all six ingredients for the cheese omelette, including eggs in two locations. Search and verify 6/6. Save after removing eggs from one location and verify 6/6 again. Save after removing them from the last location and verify 5/6 with eggs missing in detail.
- Return to the Visual Fridge and confirm its original manual selection remains. Alternate the two search entry points and inspect the same recipe under each. Verify that ordinary recipe browsing shows neutral ingredients.
- Cancel the clear confirmation, then confirm and save. Restart and check all three locations.
- Switch languages and appearance through Settings during an active search and return to the same results. Check full VoiceOver navigation on hardware.

Recipe titles, ingredients, and instructions continue to display as authored. A future enhancement tracks reviewed built-in translations, original author content, and safe fallback for missing translations. [Multilingual recipe content #40](https://github.com/41berti/FrigoChef/issues/40)

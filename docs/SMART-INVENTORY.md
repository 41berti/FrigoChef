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

**Find recipes with saved groceries** uses the saved snapshot after any draft edits have been committed. `perberesitPerReceta()` combines locations by ID. `shtoZgjedhje()` adds those ingredients to the existing temporary selection and the app opens the existing recipe results. Selecting or removing an ingredient in the Visual Fridge changes only the temporary selection. Recipe views have no inventory write path. [Temporary selection](../projekti-im/src/gjendja/zgjedhja.tsx)

A future scanner can look up exact labels with `gjejPerberesin()` and give the user a review list before entering any validated IDs in a chosen location. Unknown or ambiguous labels should stay pending until the user confirms a catalog item or enters a custom name. Use `shtoNeInventar()` on a draft and require an explicit save. A photograph supplies candidate labels. Quantities, freshness, expiration, and allergen safety require separate evidence. A future recommendation service can start from the confirmed snapshot returned by `merrInventarin()`.

## Verification

Expo lint, TypeScript, 27 Node tests, 15 Chrome scenarios, and the web, iOS, and Android exports passed on December 7, 2026. Chrome used the compiled web app with synthetic Auth and recipe responses. The steps below cover device and live-account checks.

- As a guest and then signed in, open My Inventory from Fridge and check each location and count.
- Search for an Albanian alias while using English, add a catalog ingredient to two locations, then move one entry into the other location. Check that the destination has one row.
- Add a custom label, try a case or accent variant, move it, and remove it. Save and restart Expo Go. Confirm only saved changes survived.
- Use saved groceries to find recipes. Remove one from the temporary fridge selection and reopen My Inventory to verify that the saved item remains.
- Cancel the clear confirmation, then confirm and save. Restart and check all three locations.
- Switch languages and System, Light, and Dark. Check enlarged text, narrow layouts, screen-reader announcements, Reduce Motion, and haptics on hardware.

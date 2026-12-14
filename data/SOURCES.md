# Symbol data sources

- F&O universe, nearest-expiry lot sizes, and NSE cash tokens: [Angel One SmartAPI scrip master](https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json), as listed in the [SmartAPI instrument documentation](https://smartapi.angelone.in/docs/ResponseStructure).
- Sector classification: [Nifty 500 constituents CSV](https://www.niftyindices.com/Index_Constituent_Data/ind_nifty500list.csv) (`Industry` column).
- Symbols absent from the Nifty 500 file must be assigned in `data/sector_overrides.csv`.

Fetch date: pending. Network refresh has not completed successfully in this environment. Run `npm run symbols:refresh` to retrieve and validate the current instrument master and sector data. If either source blocks the request, download both files and run:

```sh
npm run symbols:refresh -- --from-file /path/to/OpenAPIScripMaster.json /path/to/ind_nifty500list.csv
```

The output CSV and fetch date are updated only after all required fields validate.

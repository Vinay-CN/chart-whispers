# Symbol universe sources

- NSE F&O underlyings and permitted lot sizes: https://www.nseindia.com/products-services/equity-derivatives-contract-information
- NSE company names and industry classification: https://www.niftyindices.com/Index_Constituent_Data/ind_nifty500list.csv
- Angel One NSE cash equity tokens: https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json

Fetch date: pending. The official downloads could not be retrieved from this environment, so `data/fno_stocks.csv` is an explicitly marked placeholder with zero data rows. Run `npm run symbols:refresh` locally to fetch, validate, and replace it. The script writes the successful fetch date and row count here.

# Provider TODOs

- [Issue #49](https://github.com/Vinay-CN/chart-whispers/issues/49): implement `AngelOneProvider` token resolution at startup using the Angel One scrip master or `searchScrip`, then cache the resolved NSE cash `-EQ` tokens for subsequent price requests. The generated `data/fno_stocks.csv` keeps `angel_token` blank until this work is complete.

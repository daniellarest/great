export const DEMO_ASSETS = Object.freeze([
  {
    symbol: 'EVX',
    name: 'Synthetic Electric Mobility Index',
    priceCents: 18425,
    changeBasisPoints: 125,
  },
  {
    symbol: 'ORB',
    name: 'Synthetic Space Exploration Index',
    priceCents: 9270,
    changeBasisPoints: -80,
  },
  {
    symbol: 'NLC',
    name: 'Synthetic Neural Computing Index',
    priceCents: 24680,
    changeBasisPoints: 210,
  },
  {
    symbol: 'AIX',
    name: 'Synthetic AI Systems Index',
    priceCents: 13250,
    changeBasisPoints: 45,
  },
]);

export const DEMO_ASSET_BY_SYMBOL = new Map(
  DEMO_ASSETS.map((asset) => [asset.symbol, asset]),
);

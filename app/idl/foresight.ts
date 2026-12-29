/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/foresight.json`.
 */
export type Foresight = {
  "address": "FttemToEFab8UokB75Hi3LXSfMTRArpRJT9HTFBzWAEj",
  "metadata": {
    "name": "foresight",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "buy",
      "docs": [
        "Buys exactly `amount` outcome tokens for at most `max_cost`, fee included."
      ],
      "discriminator": [
        102,
        6,
        61,
        18,
        1,
        218,
        235,
        234
      ],
      "accounts": [
        {
          "name": "trader",
          "docs": [
            "Owns both trader token accounts."
          ],
          "signer": true
        },
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint and the treasury."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be open. Its quantities set the price and change with the trade."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "vault",
          "docs": [
            "This market's collateral."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "outcomeMint",
          "docs": [
            "The mint of the traded outcome."
          ],
          "writable": true
        },
        {
          "name": "traderCollateral",
          "docs": [
            "Pays for a buy or receives the proceeds of a sale."
          ],
          "writable": true
        },
        {
          "name": "traderOutcome",
          "docs": [
            "Receives bought tokens or holds the ones to sell. Must exist already; clients create it in the same transaction."
          ],
          "writable": true
        },
        {
          "name": "treasuryCollateral",
          "docs": [
            "Receives the fee. Any collateral account the treasury wallet owns."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "outcomeTokenProgram",
          "docs": [
            "Token-2022, for outcome tokens."
          ],
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        }
      ],
      "args": [
        {
          "name": "outcome",
          "type": "u8"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "maxCost",
          "type": "u64"
        },
        {
          "name": "deadline",
          "type": "i64"
        }
      ]
    },
    {
      "name": "cancelMarket",
      "docs": [
        "Cancels an invalid market, which opens refunds. Anyone may call it."
      ],
      "discriminator": [
        205,
        121,
        84,
        210,
        222,
        71,
        150,
        11
      ],
      "accounts": [
        {
          "name": "market",
          "docs": [
            "Must be settled as invalid."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "closeMarket",
      "docs": [
        "Closes a market whose close time has passed. Anyone may call it."
      ],
      "discriminator": [
        88,
        154,
        248,
        186,
        48,
        14,
        123,
        244
      ],
      "accounts": [
        {
          "name": "market",
          "docs": [
            "Must be open and past its close time."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "createMarket",
      "docs": [
        "Creates a market with its vault and outcome mints, funded by the caller."
      ],
      "discriminator": [
        103,
        226,
        97,
        235,
        200,
        188,
        251,
        254
      ],
      "accounts": [
        {
          "name": "creator",
          "docs": [
            "Pays the rent and the deposit."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint and the terms copied into the market."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "The market to create. Its address is unique per creator and market ID."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "creator"
              },
              {
                "kind": "arg",
                "path": "params.marketId"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "vault",
          "docs": [
            "The market's collateral account to create, controlled by the market."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "creatorCollateral",
          "docs": [
            "Pays the deposit. Must belong to the creator."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "outcomeTokenProgram",
          "docs": [
            "Token-2022, for outcome tokens."
          ],
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        },
        {
          "name": "systemProgram",
          "docs": [
            "Creates the market, vault and mint accounts."
          ],
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "createMarketParams"
            }
          }
        }
      ]
    },
    {
      "name": "dispute",
      "docs": [
        "Disputes the proposed outcome within its window, matching the bond."
      ],
      "discriminator": [
        216,
        92,
        128,
        146,
        202,
        85,
        135,
        73
      ],
      "accounts": [
        {
          "name": "disputer",
          "docs": [
            "Pays the rent and the bond."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must have a proposal that is still in its dispute window."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "proposal",
          "docs": [
            "The disputed proposal. Sets the deadline."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  112,
                  111,
                  115,
                  97,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "dispute",
          "docs": [
            "The dispute to create."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  115,
                  112,
                  117,
                  116,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "bondVault",
          "docs": [
            "Holds this market's bonds."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  100,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "disputerCollateral",
          "docs": [
            "Pays the bond. Must belong to the disputer."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "docs": [
            "Creates the dispute."
          ],
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "expireDispute",
      "docs": [
        "Voids a market whose dispute got no ruling in time, refunding both",
        "bonds. Anyone may call it."
      ],
      "discriminator": [
        241,
        116,
        178,
        182,
        234,
        173,
        61,
        120
      ],
      "accounts": [
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be disputed, with the ruling deadline passed."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "proposal",
          "docs": [
            "The disputed proposal."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  112,
                  111,
                  115,
                  97,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "dispute",
          "docs": [
            "The dispute to expire. Sets the deadline."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  115,
                  112,
                  117,
                  116,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "bondVault",
          "docs": [
            "Holds both bonds."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  100,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "proposerCollateral",
          "docs": [
            "Any collateral account the proposer owns."
          ],
          "writable": true
        },
        {
          "name": "disputerCollateral",
          "docs": [
            "Any collateral account the disputer owns."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "finalize",
      "docs": [
        "Resolves a market whose answer can no longer change. Anyone may call it."
      ],
      "discriminator": [
        171,
        61,
        218,
        56,
        127,
        115,
        12,
        217
      ],
      "accounts": [
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be proposed with its window over, or settled with a valid outcome."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "proposal",
          "docs": [
            "The market's proposal."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  112,
                  111,
                  115,
                  97,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "bondVault",
          "docs": [
            "Holds the proposer's bond, unless a dispute was settled."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  100,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "proposerCollateral",
          "docs": [
            "Any collateral account the proposer owns. Anyone can create one, so the",
            "proposer can't block this by closing theirs."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "initializeConfig",
      "docs": [
        "Creates the global config. Upgrade authority only."
      ],
      "discriminator": [
        208,
        127,
        21,
        1,
        194,
        190,
        196,
        70
      ],
      "accounts": [
        {
          "name": "authority",
          "docs": [
            "Upgrade authority; pays the rent."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "admin",
          "docs": [
            "The first admin; may be the same key as `authority`. It must sign, so the",
            "config can't be locked for good by a mistyped address."
          ],
          "signer": true
        },
        {
          "name": "config",
          "docs": [
            "The config to create."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "The token every market will use. `token::Mint` only accepts the classic SPL Token program. Token-2022",
            "extensions such as transfer fees or a permanent delegate could leave a",
            "vault holding less than the program expects."
          ]
        },
        {
          "name": "program",
          "docs": [
            "This program; proves that `program_data` belongs to it."
          ],
          "address": "FttemToEFab8UokB75Hi3LXSfMTRArpRJT9HTFBzWAEj"
        },
        {
          "name": "programData"
        },
        {
          "name": "systemProgram",
          "docs": [
            "Creates the config account."
          ],
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "initializeConfigParams"
            }
          }
        }
      ]
    },
    {
      "name": "proposeOutcome",
      "docs": [
        "Proposes the winning outcome of a closed market, posting the bond."
      ],
      "discriminator": [
        147,
        78,
        55,
        89,
        179,
        236,
        26,
        248
      ],
      "accounts": [
        {
          "name": "proposer",
          "docs": [
            "Pays the rent and the bond."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be closed. Sets the bond and the dispute window."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "proposal",
          "docs": [
            "The proposal to create."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  112,
                  111,
                  115,
                  97,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "bondVault",
          "docs": [
            "Holds this market's bonds, controlled by the market. It is separate from",
            "the collateral vault so bonds and payouts can never draw on each other."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  100,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "proposerCollateral",
          "docs": [
            "Pays the bond. Must belong to the proposer."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "docs": [
            "Creates the proposal and the bond vault."
          ],
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "outcome",
          "type": "u8"
        }
      ]
    },
    {
      "name": "redeem",
      "docs": [
        "Burns `amount` outcome tokens for their payout: 1:1 for the winner of a",
        "resolved market, or an equal share for any outcome of a cancelled one."
      ],
      "discriminator": [
        184,
        12,
        86,
        149,
        70,
        196,
        97,
        225
      ],
      "accounts": [
        {
          "name": "holder",
          "docs": [
            "Owns both holder token accounts."
          ],
          "signer": true
        },
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be resolved or cancelled."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "vault",
          "docs": [
            "This market's collateral."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "outcomeMint",
          "docs": [
            "The mint of the redeemed outcome."
          ],
          "writable": true
        },
        {
          "name": "holderOutcome",
          "docs": [
            "Holds the tokens to burn."
          ],
          "writable": true
        },
        {
          "name": "holderCollateral",
          "docs": [
            "Receives the payout."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "outcomeTokenProgram",
          "docs": [
            "Token-2022, for outcome tokens."
          ],
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        }
      ],
      "args": [
        {
          "name": "outcome",
          "type": "u8"
        },
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "sell",
      "docs": [
        "Sells exactly `amount` outcome tokens for at least `min_proceeds`, after",
        "the fee."
      ],
      "discriminator": [
        51,
        230,
        133,
        164,
        1,
        127,
        131,
        173
      ],
      "accounts": [
        {
          "name": "trader",
          "docs": [
            "Owns both trader token accounts."
          ],
          "signer": true
        },
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint and the treasury."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be open. Its quantities set the price and change with the trade."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "vault",
          "docs": [
            "This market's collateral."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "outcomeMint",
          "docs": [
            "The mint of the traded outcome."
          ],
          "writable": true
        },
        {
          "name": "traderCollateral",
          "docs": [
            "Pays for a buy or receives the proceeds of a sale."
          ],
          "writable": true
        },
        {
          "name": "traderOutcome",
          "docs": [
            "Receives bought tokens or holds the ones to sell. Must exist already; clients create it in the same transaction."
          ],
          "writable": true
        },
        {
          "name": "treasuryCollateral",
          "docs": [
            "Receives the fee. Any collateral account the treasury wallet owns."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "outcomeTokenProgram",
          "docs": [
            "Token-2022, for outcome tokens."
          ],
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        }
      ],
      "args": [
        {
          "name": "outcome",
          "type": "u8"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "minProceeds",
          "type": "u64"
        },
        {
          "name": "deadline",
          "type": "i64"
        }
      ]
    },
    {
      "name": "settleDispute",
      "docs": [
        "Rules on a dispute and pays out the bonds. Admin only."
      ],
      "discriminator": [
        155,
        147,
        5,
        44,
        20,
        204,
        146,
        43
      ],
      "accounts": [
        {
          "name": "admin",
          "docs": [
            "The arbiter. Must be the admin stored in `config`."
          ],
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "docs": [
            "Source of the arbiter, the collateral mint and the treasury."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be disputed, with time left to rule."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "proposal",
          "docs": [
            "The disputed proposal."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  112,
                  111,
                  115,
                  97,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "dispute",
          "docs": [
            "The dispute to settle."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  115,
                  112,
                  117,
                  116,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "bondVault",
          "docs": [
            "Holds both bonds."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  100,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "proposerCollateral",
          "docs": [
            "Any collateral account the proposer owns, so neither side can block the",
            "ruling by closing one."
          ],
          "writable": true
        },
        {
          "name": "disputerCollateral",
          "docs": [
            "Any collateral account the disputer owns."
          ],
          "writable": true
        },
        {
          "name": "treasuryCollateral",
          "docs": [
            "Receives the fee. Any collateral account the treasury wallet owns."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "ruling",
          "type": {
            "defined": {
              "name": "answer"
            }
          }
        }
      ]
    },
    {
      "name": "updateConfig",
      "docs": [
        "Changes config values, and optionally the admin. Admin only."
      ],
      "discriminator": [
        29,
        158,
        252,
        191,
        10,
        83,
        219,
        99
      ],
      "accounts": [
        {
          "name": "admin",
          "docs": [
            "Must be the admin stored in `config`."
          ],
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "docs": [
            "The config to change."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "newAdmin",
          "docs": [
            "Pass to hand over the admin role. It must sign, so the role can't be",
            "lost to a mistyped address."
          ],
          "signer": true,
          "optional": true
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "updateConfigParams"
            }
          }
        }
      ]
    },
    {
      "name": "withdrawLiquidity",
      "docs": [
        "Pays the creator everything in the vault that holders aren't owed."
      ],
      "discriminator": [
        149,
        158,
        33,
        185,
        47,
        243,
        253,
        31
      ],
      "accounts": [
        {
          "name": "creator",
          "docs": [
            "Must be the market's creator."
          ],
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "config",
          "docs": [
            "Source of the collateral mint."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "docs": [
            "Must be resolved or cancelled."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "docs": [
            "Must be the mint in `config`."
          ],
          "relations": [
            "config"
          ]
        },
        {
          "name": "vault",
          "docs": [
            "This market's collateral."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "creatorCollateral",
          "docs": [
            "Receives the withdrawal."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Classic SPL Token, for collateral."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "dispute",
      "discriminator": [
        36,
        49,
        241,
        67,
        40,
        36,
        241,
        74
      ]
    },
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "proposal",
      "discriminator": [
        26,
        94,
        189,
        187,
        116,
        136,
        53,
        33
      ]
    }
  ],
  "events": [
    {
      "name": "configInitialized",
      "discriminator": [
        181,
        49,
        200,
        156,
        19,
        167,
        178,
        91
      ]
    },
    {
      "name": "configUpdated",
      "discriminator": [
        40,
        241,
        230,
        122,
        11,
        19,
        198,
        194
      ]
    },
    {
      "name": "disputeExpired",
      "discriminator": [
        28,
        47,
        191,
        124,
        204,
        113,
        101,
        116
      ]
    },
    {
      "name": "disputeSettled",
      "discriminator": [
        254,
        31,
        147,
        164,
        50,
        13,
        223,
        158
      ]
    },
    {
      "name": "liquidityWithdrawn",
      "discriminator": [
        240,
        120,
        73,
        139,
        154,
        31,
        218,
        68
      ]
    },
    {
      "name": "marketCancelled",
      "discriminator": [
        139,
        163,
        33,
        168,
        19,
        180,
        81,
        170
      ]
    },
    {
      "name": "marketClosed",
      "discriminator": [
        86,
        91,
        119,
        43,
        94,
        0,
        217,
        113
      ]
    },
    {
      "name": "marketCreated",
      "discriminator": [
        88,
        184,
        130,
        231,
        226,
        84,
        6,
        58
      ]
    },
    {
      "name": "marketFinalized",
      "discriminator": [
        83,
        62,
        66,
        204,
        37,
        76,
        234,
        179
      ]
    },
    {
      "name": "outcomeDisputed",
      "discriminator": [
        245,
        28,
        241,
        123,
        136,
        138,
        136,
        108
      ]
    },
    {
      "name": "outcomeProposed",
      "discriminator": [
        100,
        79,
        89,
        60,
        234,
        81,
        68,
        43
      ]
    },
    {
      "name": "redeemed",
      "discriminator": [
        14,
        29,
        183,
        71,
        31,
        165,
        107,
        38
      ]
    },
    {
      "name": "traded",
      "discriminator": [
        225,
        202,
        73,
        175,
        147,
        43,
        160,
        150
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "notUpgradeAuthority",
      "msg": "Only the program's upgrade authority can initialize the config"
    },
    {
      "code": 6001,
      "name": "notAdmin",
      "msg": "Only the config admin can do this"
    },
    {
      "code": 6002,
      "name": "feeTooHigh",
      "msg": "Fee is above the maximum"
    },
    {
      "code": 6003,
      "name": "bondOutOfRange",
      "msg": "Bond is outside the allowed range"
    },
    {
      "code": 6004,
      "name": "disputeWindowOutOfRange",
      "msg": "Dispute window is outside the allowed range"
    },
    {
      "code": 6005,
      "name": "invalidAddress",
      "msg": "Admin and treasury can't be the default public key"
    },
    {
      "code": 6006,
      "name": "invalidCollateralMint",
      "msg": "The collateral mint must have 6 decimals"
    },
    {
      "code": 6007,
      "name": "outcomeCountOutOfRange",
      "msg": "Outcome count is outside the allowed range"
    },
    {
      "code": 6008,
      "name": "liquidityOutOfRange",
      "msg": "Liquidity is outside the allowed range"
    },
    {
      "code": 6009,
      "name": "closeTimeOutOfRange",
      "msg": "Close time is too soon or too far away"
    },
    {
      "code": 6010,
      "name": "invalidOutcomeMints",
      "msg": "Pass one outcome mint PDA per outcome, in order"
    },
    {
      "code": 6011,
      "name": "invalidOutcome",
      "msg": "The market has no such outcome"
    },
    {
      "code": 6012,
      "name": "marketNotOpen",
      "msg": "The market is not open for trading"
    },
    {
      "code": 6013,
      "name": "deadlinePassed",
      "msg": "The trade's deadline has passed"
    },
    {
      "code": 6014,
      "name": "slippageExceeded",
      "msg": "The price moved past the trade's limit"
    },
    {
      "code": 6015,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6016,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6017,
      "name": "insufficientQuantity",
      "msg": "Can't sell more tokens than the market has sold"
    },
    {
      "code": 6018,
      "name": "closeTimeNotReached",
      "msg": "The market's close time has not passed yet"
    },
    {
      "code": 6019,
      "name": "marketNotClosed",
      "msg": "The market is not closed and awaiting a proposal"
    },
    {
      "code": 6020,
      "name": "marketNotProposed",
      "msg": "The market has no proposal open to dispute"
    },
    {
      "code": 6021,
      "name": "disputeWindowEnded",
      "msg": "The dispute window has ended"
    },
    {
      "code": 6022,
      "name": "disputeWindowNotEnded",
      "msg": "The dispute window has not ended yet"
    },
    {
      "code": 6023,
      "name": "marketNotDisputed",
      "msg": "The market has no dispute to settle"
    },
    {
      "code": 6024,
      "name": "marketNotFinalizable",
      "msg": "The market is not ready to finalize"
    },
    {
      "code": 6025,
      "name": "marketInvalid",
      "msg": "The market was ruled invalid, so it must be cancelled instead"
    },
    {
      "code": 6026,
      "name": "rulingWindowEnded",
      "msg": "The arbiter's time to rule has ended"
    },
    {
      "code": 6027,
      "name": "rulingWindowNotEnded",
      "msg": "The arbiter still has time to rule"
    },
    {
      "code": 6028,
      "name": "marketNotCancellable",
      "msg": "Only a market ruled invalid can be cancelled"
    },
    {
      "code": 6029,
      "name": "marketNotPayable",
      "msg": "The market is not resolved or cancelled yet"
    },
    {
      "code": 6030,
      "name": "losingOutcome",
      "msg": "This outcome did not win"
    },
    {
      "code": 6031,
      "name": "payoutTooSmall",
      "msg": "The amount is too small to pay out anything"
    },
    {
      "code": 6032,
      "name": "notCreator",
      "msg": "Only the market's creator can do this"
    },
    {
      "code": 6033,
      "name": "nothingToWithdraw",
      "msg": "Everything left in the vault is owed to token holders"
    }
  ],
  "types": [
    {
      "name": "answer",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "outcome",
            "fields": [
              "u8"
            ]
          },
          {
            "name": "invalid"
          }
        ]
      }
    },
    {
      "name": "config",
      "docs": [
        "Global protocol settings. One per program, at `[\"config\"]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "docs": [
              "Can update this config; also the dispute arbiter in v1."
            ],
            "type": "pubkey"
          },
          {
            "name": "treasury",
            "docs": [
              "Receives protocol fees."
            ],
            "type": "pubkey"
          },
          {
            "name": "collateralMint",
            "docs": [
              "The one token used for trading, bonds and payouts in every market.",
              "Set at initialization and never changed: existing vaults hold it."
            ],
            "type": "pubkey"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "defaultBond",
            "docs": [
              "In collateral base units."
            ],
            "type": "u64"
          },
          {
            "name": "defaultDisputeWindow",
            "docs": [
              "In seconds."
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "configInitialized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "treasury",
            "type": "pubkey"
          },
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "defaultBond",
            "type": "u64"
          },
          {
            "name": "defaultDisputeWindow",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "configUpdated",
      "docs": [
        "Carries the full config after the update, so indexers need no prior state."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "treasury",
            "type": "pubkey"
          },
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "defaultBond",
            "type": "u64"
          },
          {
            "name": "defaultDisputeWindow",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "createMarketParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u64"
          },
          {
            "name": "questionHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "outcomeCount",
            "type": "u8"
          },
          {
            "name": "liquidity",
            "docs": [
              "LMSR liquidity parameter `b`, in collateral base units."
            ],
            "type": "u64"
          },
          {
            "name": "closeTime",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "dispute",
      "docs": [
        "A challenge to a market's proposal, at `[\"dispute\", market]`. Its bond joins",
        "the proposer's in the bond vault. Its progress is the market's status."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "disputer",
            "type": "pubkey"
          },
          {
            "name": "bond",
            "docs": [
              "In collateral base units. Always equal to the proposer's bond."
            ],
            "type": "u64"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "rulingDeadline",
            "docs": [
              "The arbiter can rule strictly before this time; from it on, anyone can",
              "expire the dispute."
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "disputeExpired",
      "docs": [
        "The arbiter missed the ruling deadline. Both bonds were refunded."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "disputeSettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "arbiter",
            "type": "pubkey"
          },
          {
            "name": "ruling",
            "type": {
              "defined": {
                "name": "answer"
              }
            }
          },
          {
            "name": "proposerPayout",
            "type": "u64"
          },
          {
            "name": "disputerPayout",
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "initializeConfigParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "treasury",
            "type": "pubkey"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "defaultBond",
            "type": "u64"
          },
          {
            "name": "defaultDisputeWindow",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "liquidityWithdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "market",
      "docs": [
        "One market, at `[\"market\", creator, market_id]`.",
        "",
        "Related PDAs: the collateral vault at `[\"vault\", market]`, and the mint for",
        "outcome `i` at `[\"outcome\", market, [i]]`. The market PDA is the authority",
        "of all of them. Only their bumps are stored, since the addresses follow."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "docs": [
              "Chosen by the creator; unique per creator."
            ],
            "type": "u64"
          },
          {
            "name": "questionHash",
            "docs": [
              "Hash of the off-chain metadata (question, outcome names, sources)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "marketStatus"
              }
            }
          },
          {
            "name": "closeTime",
            "type": "i64"
          },
          {
            "name": "liquidity",
            "docs": [
              "LMSR liquidity parameter `b`, in collateral base units."
            ],
            "type": "u64"
          },
          {
            "name": "quantities",
            "docs": [
              "Outcome tokens sold and not yet redeemed, by outcome. Holders can burn",
              "tokens directly, so this is at least the mint's supply. Entries past `outcome_count` stay 0."
            ],
            "type": {
              "array": [
                "u64",
                8
              ]
            }
          },
          {
            "name": "outcomeCount",
            "type": "u8"
          },
          {
            "name": "feeBps",
            "docs": [
              "Copied from `Config` at creation, so later config changes can't alter",
              "the terms of a market people already trade in."
            ],
            "type": "u16"
          },
          {
            "name": "bond",
            "type": "u64"
          },
          {
            "name": "disputeWindow",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          },
          {
            "name": "outcomeMintBumps",
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          },
          {
            "name": "answer",
            "docs": [
              "Set once, by `settle_dispute` or an undisputed `finalize`. Only final",
              "for payouts when the status is `Resolved` or `Cancelled`."
            ],
            "type": {
              "option": {
                "defined": {
                  "name": "answer"
                }
              }
            }
          }
        ]
      }
    },
    {
      "name": "marketCancelled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u64"
          },
          {
            "name": "questionHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "outcomeCount",
            "type": "u8"
          },
          {
            "name": "liquidity",
            "type": "u64"
          },
          {
            "name": "deposit",
            "docs": [
              "Collateral the creator put in the vault."
            ],
            "type": "u64"
          },
          {
            "name": "closeTime",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketFinalized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "docs": [
              "The winning outcome."
            ],
            "type": "u8"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "open"
          },
          {
            "name": "closed"
          },
          {
            "name": "proposed"
          },
          {
            "name": "disputed"
          },
          {
            "name": "settled"
          },
          {
            "name": "resolved"
          },
          {
            "name": "cancelled"
          }
        ]
      }
    },
    {
      "name": "outcomeDisputed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "disputer",
            "type": "pubkey"
          },
          {
            "name": "bond",
            "type": "u64"
          },
          {
            "name": "rulingDeadline",
            "type": "i64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "outcomeProposed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "proposer",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": "u8"
          },
          {
            "name": "bond",
            "type": "u64"
          },
          {
            "name": "proposedAt",
            "type": "i64"
          },
          {
            "name": "disputeDeadline",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "proposal",
      "docs": [
        "The proposed answer to a market, at `[\"proposal\", market]`.",
        "",
        "Its bond is held in the token account at `[\"bond_vault\", market]`, whose",
        "authority is the market PDA."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "proposer",
            "docs": [
              "Gets the bond back if the answer stands."
            ],
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": "u8"
          },
          {
            "name": "bond",
            "docs": [
              "In collateral base units."
            ],
            "type": "u64"
          },
          {
            "name": "proposedAt",
            "type": "i64"
          },
          {
            "name": "disputeDeadline",
            "docs": [
              "Disputes are accepted strictly before this time; from it on, an",
              "undisputed proposal can be finalized."
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "bondVaultBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "redeemed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "holder",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": "u8"
          },
          {
            "name": "amount",
            "docs": [
              "Outcome tokens burned."
            ],
            "type": "u64"
          },
          {
            "name": "payout",
            "docs": [
              "Collateral paid."
            ],
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "traded",
      "docs": [
        "A buy or a sell. Holds enough to build price history without other reads."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": "u8"
          },
          {
            "name": "isBuy",
            "type": "bool"
          },
          {
            "name": "amount",
            "docs": [
              "Outcome tokens bought or sold."
            ],
            "type": "u64"
          },
          {
            "name": "collateral",
            "docs": [
              "Collateral into (buy) or out of (sell) the vault. A buyer pays the fee",
              "on top; a seller receives this minus the fee."
            ],
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          },
          {
            "name": "prices",
            "docs": [
              "Prices after the trade, scaled by `PRICE_SCALE`; unused entries are 0."
            ],
            "type": {
              "array": [
                "u64",
                8
              ]
            }
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "updateConfigParams",
      "docs": [
        "Fields to change; `None` keeps the current value. The admin is not here",
        "because changing it needs the new admin's signature (see `UpdateConfig`),",
        "and the collateral mint is not here because it can't change."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "treasury",
            "type": {
              "option": "pubkey"
            }
          },
          {
            "name": "feeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "defaultBond",
            "type": {
              "option": "u64"
            }
          },
          {
            "name": "defaultDisputeWindow",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "bondVaultSeed",
      "type": "bytes",
      "value": "[98, 111, 110, 100, 95, 118, 97, 117, 108, 116]"
    },
    {
      "name": "collateralDecimals",
      "docs": [
        "Required of the collateral mint, and used for outcome tokens too, so one",
        "winning token redeems for exactly one collateral token. The limits below are",
        "only meaningful at this precision."
      ],
      "type": "u8",
      "value": "6"
    },
    {
      "name": "configSeed",
      "type": "bytes",
      "value": "[99, 111, 110, 102, 105, 103]"
    },
    {
      "name": "disputeSeed",
      "type": "bytes",
      "value": "[100, 105, 115, 112, 117, 116, 101]"
    },
    {
      "name": "marketSeed",
      "type": "bytes",
      "value": "[109, 97, 114, 107, 101, 116]"
    },
    {
      "name": "maxBond",
      "type": "u64",
      "value": "100000000000"
    },
    {
      "name": "maxDisputeWindow",
      "type": "i64",
      "value": "1209600"
    },
    {
      "name": "maxFeeBps",
      "docs": [
        "Hard limits on what the admin can configure. They live in code, not in",
        "`Config`, so a compromised admin key can't set a confiscatory fee or a",
        "dispute window too short to use.",
        "",
        "5%."
      ],
      "type": "u16",
      "value": "500"
    },
    {
      "name": "maxLiquidity",
      "type": "u64",
      "value": "1000000000000"
    },
    {
      "name": "maxMarketDuration",
      "type": "i64",
      "value": "31536000"
    },
    {
      "name": "maxOutcomes",
      "type": "u8",
      "value": "8"
    },
    {
      "name": "minBond",
      "docs": [
        "Bonds are in collateral base units. At `COLLATERAL_DECIMALS` the",
        "limits are 1 to 100,000 tokens. A zero bond would make spam proposals free."
      ],
      "type": "u64",
      "value": "1000000"
    },
    {
      "name": "minDisputeWindow",
      "docs": [
        "Dispute window limits, in seconds: 1 minute to 14 days. The floor is this",
        "low so the whole lifecycle can be demoed on devnet in a few minutes; raise",
        "it before any deployment that holds real funds."
      ],
      "type": "i64",
      "value": "60"
    },
    {
      "name": "minLiquidity",
      "docs": [
        "Limits on the LMSR liquidity parameter `b`: 10 to 1,000,000 tokens.",
        "Very small values make every trade swing the price; the maximum keeps the",
        "fixed-point math far from overflow."
      ],
      "type": "u64",
      "value": "10000000"
    },
    {
      "name": "minMarketDuration",
      "docs": [
        "How far ahead a market may close, in seconds: 1 minute to 1 year."
      ],
      "type": "i64",
      "value": "60"
    },
    {
      "name": "minOutcomes",
      "docs": [
        "Creating a market makes one mint per outcome in a single transaction, and",
        "`Market` stores a quantity for each, so the maximum bounds both."
      ],
      "type": "u8",
      "value": "2"
    },
    {
      "name": "outcomeMintSeed",
      "type": "bytes",
      "value": "[111, 117, 116, 99, 111, 109, 101]"
    },
    {
      "name": "proposalSeed",
      "type": "bytes",
      "value": "[112, 114, 111, 112, 111, 115, 97, 108]"
    },
    {
      "name": "rulingWindow",
      "docs": [
        "How long the arbiter has to rule on a dispute: 7 days. After that anyone can",
        "expire the dispute, so an absent arbiter can't lock funds forever."
      ],
      "type": "i64",
      "value": "604800"
    },
    {
      "name": "vaultSeed",
      "type": "bytes",
      "value": "[118, 97, 117, 108, 116]"
    }
  ]
};

//! Keeps the frontend's quotes equal to the program's. This test writes down
//! what the Rust math returns, and `app/lib/lmsr.test.ts` checks that the
//! TypeScript port returns the same.
//!
//! After changing the math, regenerate the file and commit it:
//! `UPDATE_VECTORS=1 cargo test --test test_quote_vectors`

use foresight::{
    math::{
        fee::fee,
        lmsr::{buy_cost, prices, required_deposit, sell_proceeds},
    },
    MAX_LIQUIDITY, MIN_LIQUIDITY,
};

const PATH: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../app/lib/lmsr.vectors.json"
);
const TOKEN: u64 = 1_000_000;
const FEE_BPS: u16 = 100;

/// A quoted, comma-separated list: u64 values don't fit in a JSON number.
fn list(values: &[u64]) -> String {
    let values: Vec<String> = values.iter().map(|v| format!("\"{v}\"")).collect();
    format!("[{}]", values.join(", "))
}

fn case(quantities: &[u64], liquidity: u64, outcome: usize, amount: u64) -> String {
    let buy = buy_cost(quantities, liquidity, outcome, amount).unwrap();
    // Not enough tokens sold to sell this many back.
    let sell = sell_proceeds(quantities, liquidity, outcome, amount).ok();
    let sell = sell.map_or("null".into(), |sell| format!("\"{sell}\""));
    let count = quantities.len();
    format!(
        "  {{ \"quantities\": {}, \"liquidity\": \"{liquidity}\", \"outcome\": {outcome}, \
         \"amount\": \"{amount}\", \"buyCost\": \"{buy}\", \"buyFee\": \"{}\", \
         \"sellProceeds\": {sell}, \"prices\": {}, \"deposit\": \"{}\" }}",
        list(quantities),
        fee(buy, FEE_BPS).unwrap(),
        list(&prices(quantities, liquidity).unwrap()[..count]),
        required_deposit(liquidity, count as u8).unwrap(),
    )
}

#[test]
fn frontend_vectors_are_current() {
    let mut cases = vec![];
    for liquidity in [MIN_LIQUIDITY, 1_000 * TOKEN, 1_234_567_891, MAX_LIQUIDITY] {
        let b = liquidity;
        let markets: [&[u64]; 8] = [
            &[0, 0],
            &[b / 3, b / 7],
            &[1, 2 * b],
            // Far enough apart that the first term is cut off to 0.
            &[0, 50 * b],
            &[44 * b, 0],
            &[b / 2, 0, b / 5],
            &[b, b / 9, 0, 3 * b, b / 4],
            &[7, b, 2 * b, b / 3, 0, b / 11, 5 * b, 4 * b],
        ];
        for quantities in markets {
            for outcome in [0, quantities.len() - 1] {
                for amount in [1, TOKEN, b / 10 + 3, 2 * b] {
                    cases.push(case(quantities, liquidity, outcome, amount));
                }
            }
        }
    }
    let expected = format!("[\n{}\n]\n", cases.join(",\n"));

    if std::env::var_os("UPDATE_VECTORS").is_some() {
        std::fs::write(PATH, &expected).unwrap();
    }
    let actual = std::fs::read_to_string(PATH).unwrap_or_default();
    assert!(
        actual == expected,
        "app/lib/lmsr.vectors.json is out of date; see the top of this file"
    );
}

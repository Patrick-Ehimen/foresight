//! `exp` and `ln` in unsigned Q64.64 fixed point: a `u128` whose low 64 bits are
//! the fraction, so `1.0` is `1 << 64`.
//!
//! A binary scale rather than 1e18 because rescaling a product is then a shift,
//! not a 128-bit division, which is slow on-chain. It is also more precise: one
//! unit in the last place (ulp) is `2^-64`, about 5.4e-20.
//!
//! The functions accept only the ranges LMSR needs. Within them no intermediate
//! value reaches `2^128`, so plain operators are safe here; `overflow-checks` is
//! on in release builds as a backstop. Callers must check their own arithmetic.

pub const ONE: u128 = 1 << 64;

/// `exp_neg` returns 0 from here on: `exp(-45)` is about half an ulp.
pub const EXP_CUTOFF: u128 = 45;

/// Largest input `ln` accepts: a sum of 8 terms, each at most 1.
pub const LN_MAX_INPUT: u128 = 8 * ONE;

/// Error bounds in ulps; derived at each function.
pub const EXP_MAX_ERROR: u128 = 8;
pub const LN_MAX_ERROR: u128 = 10;

const LN_2: u128 = 12_786_308_645_202_655_660;
const SQRT_2: u128 = 26_087_635_650_665_564_425;
/// `1 / ln(2)` with 63 fractional bits, rounded down.
const INV_LN_2_Q63: u128 = 13_306_513_097_844_322_491;

/// `1 / i!` for i = 0..=18.
const INV_FACTORIAL: [u128; 19] = [
    18_446_744_073_709_551_616,
    18_446_744_073_709_551_616,
    9_223_372_036_854_775_808,
    3_074_457_345_618_258_603,
    768_614_336_404_564_651,
    153_722_867_280_912_930,
    25_620_477_880_152_155,
    3_660_068_268_593_165,
    457_508_533_574_146,
    50_834_281_508_238,
    5_083_428_150_824,
    462_129_831_893,
    38_510_819_324,
    2_962_370_717,
    211_597_908,
    14_106_527,
    881_658,
    51_862,
    2_881,
];

/// `1 / (2i + 1)` for i = 0..=12.
const INV_ODD: [u128; 13] = [
    18_446_744_073_709_551_616,
    6_148_914_691_236_517_205,
    3_689_348_814_741_910_323,
    2_635_249_153_387_078_802,
    2_049_638_230_412_172_402,
    1_676_976_733_973_595_601,
    1_418_980_313_362_273_201,
    1_229_782_938_247_303_441,
    1_085_102_592_571_150_095,
    970_881_267_037_344_822,
    878_416_384_462_359_601,
    802_032_351_030_850_070,
    737_869_762_948_382_065,
];

/// Multiplies two Q64.64 values, rounding down. Needs `a * b < 2^128`.
fn mul(a: u128, b: u128) -> u128 {
    (a * b) >> 64
}

/// `exp(-x)`, within `EXP_MAX_ERROR` ulps.
///
/// Splits `x = k * ln(2) + r`, so `exp(-x) = exp(-r) / 2^k` with `r` in about
/// `[0, ln 2]`, and evaluates the Taylor series of `exp(-r)`.
///
/// Error: the dropped terms are below `0.7^19 / 19! < 2^-66`. Each step adds at
/// most 2 ulps (coefficient and product rounding), and later steps shrink that
/// by `r`, for a total below `2 / (1 - 0.7) < 7`. The error in `k * LN_2` is at
/// most `k / 2` ulps and is divided by `2^k`, so it stays below 1.
pub fn exp_neg(x: u128) -> u128 {
    if x >= EXP_CUTOFF * ONE {
        return 0;
    }
    // Both factors are rounded down, so k is never too large and r never
    // negative. x < 2^70, so the product is below 2^126.
    let k = ((x >> 8) * INV_LN_2_Q63) >> (56 + 63);
    let r = x - k * LN_2;

    let mut sum = 0;
    for coefficient in INV_FACTORIAL.iter().rev() {
        // The series alternates: c0 - r * (c1 - r * (c2 - ...)).
        sum = coefficient - mul(r, sum);
    }
    sum >> k
}

/// `ln(y)` for `y` in `[1, 8]`, within `LN_MAX_ERROR` ulps.
///
/// Writes `y = 2^k * m` with `m` in `[1/sqrt(2), sqrt(2)]`, then uses
/// `ln(m) = 2 * atanh(z)`, `z = (m - 1) / (m + 1)`. As `|z| < 0.172`, the series
/// `z + z^3/3 + z^5/5 + ...` gains over 5 bits per term.
///
/// Error: the dropped terms are below `2^-68`. Rounding `y`, `z`, the series and
/// the final product adds under 8 ulps, and `k * LN_2` at most 1.5.
pub fn ln(y: u128) -> u128 {
    debug_assert!((ONE..=LN_MAX_INPUT).contains(&y));
    let k = u128::from(63 - y.leading_zeros());
    let m = y >> k;
    if m <= SQRT_2 {
        k * LN_2 + two_atanh(m - ONE, m + ONE)
    } else {
        // Use m / 2, which is below 1, and subtract its negated logarithm.
        (k + 1) * LN_2 - two_atanh(2 * ONE - m, 2 * ONE + m)
    }
}

/// `2 * atanh(numerator / denominator)`, for ratios up to 0.172.
fn two_atanh(numerator: u128, denominator: u128) -> u128 {
    // The numerator is below 0.6 * 2^64, so the shift can't overflow.
    let z = (numerator << 64) / denominator;
    let z_squared = mul(z, z);
    let mut sum = 0;
    for coefficient in INV_ODD.iter().rev() {
        sum = coefficient + mul(z_squared, sum);
    }
    2 * mul(z, sum)
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    // Expected values below were computed with 70-digit decimals and rounded to
    // the nearest ulp.

    const EXP_VECTORS: &[(u128, u128)] = &[
        (0, 18_446_744_073_709_551_616),
        (1, 18_446_744_073_709_551_615),
        (4_294_967_296, 18_446_744_069_414_584_320),
        (9_223_372_036_854_775_808, 11_188_515_852_577_165_300),
        (12_786_308_645_202_655_659, 9_223_372_036_854_775_808),
        (12_786_308_645_202_655_660, 9_223_372_036_854_775_808),
        (12_786_308_645_202_655_661, 9_223_372_036_854_775_807),
        (18_446_744_073_709_551_615, 6_786_177_901_268_885_275),
        (18_446_744_073_709_551_616, 6_786_177_901_268_885_275),
        (127_863_086_452_026_556_598, 18_014_398_509_481_984),
        (184_467_440_737_095_516_160, 837_480_885_292_947),
        (553_402_322_211_286_560_825, 1_726_177),
        (820_880_111_280_075_046_912, 1),
        (183_505_726_384_713_937_976, 882_300_833_939_786),
        (67_347_853_917_828_622_094, 479_003_873_697_088_985),
        (642_339_135_128_645_349_171, 13_907),
        (689_275_300_611_517_638_673, 1_092),
        (607_076_888_410_727_187_573, 94_063),
        (92_925_393_275_891_119_564, 119_719_020_036_161_995),
        (7_713_914_763_314_685_786, 12_142_548_927_916_501_800),
        (17_482_144_350_526_720_241, 7_150_476_070_073_142_749),
        (29_248_076_879_866_168_527, 3_778_573_121_318_849_951),
        (18_008_728_104_892_228_252, 6_949_243_294_726_771_760),
        (23_789_092_497_494_884_013, 5_079_834_049_225_741_035),
        (9_973_894_190_648_387_236, 10_742_437_240_291_686_098),
    ];

    const LN_VECTORS: &[(u128, u128)] = &[
        (18_446_744_073_709_551_616, 0),
        (18_446_744_073_709_551_617, 1),
        (18_446_744_078_004_518_912, 4_294_967_296),
        (26_087_635_650_665_564_424, 6_393_154_322_601_327_829),
        (26_087_635_650_665_564_425, 6_393_154_322_601_327_830),
        (26_087_635_650_665_564_426, 6_393_154_322_601_327_831),
        (36_893_488_147_419_103_231, 12_786_308_645_202_655_659),
        (36_893_488_147_419_103_232, 12_786_308_645_202_655_660),
        (36_893_488_147_419_103_233, 12_786_308_645_202_655_660),
        (55_340_232_221_128_654_848, 20_265_819_725_292_939_639),
        (73_786_976_294_838_206_463, 25_572_617_290_405_311_319),
        (92_233_720_368_547_758_080, 29_688_889_273_197_213_360),
        (129_127_208_515_966_862_311, 35_895_706_510_057_371_094),
        (147_573_952_589_676_412_927, 38_358_925_935_607_966_979),
        (147_573_952_589_676_412_928, 38_358_925_935_607_966_979),
        (97_924_205_657_677_325_912, 30_793_258_456_706_604_438),
        (49_474_217_379_825_035_311, 18_198_889_763_528_912_854),
        (102_962_349_735_808_195_554, 31_718_724_543_297_807_578),
        (58_805_840_944_173_143_367, 21_386_293_686_442_307_924),
        (120_784_566_360_193_709_522, 34_663_657_409_356_189_350),
        (28_857_501_545_420_484_663, 8_254_587_704_633_039_045),
        (77_586_244_027_542_890_929, 26_498_789_585_567_354_342),
        (83_595_483_555_057_021_268, 27_874_904_710_113_323_486),
        (79_581_968_752_029_759_256, 26_967_288_926_922_710_206),
    ];

    #[test]
    fn exp_matches_high_precision_values() {
        for &(x, expected) in EXP_VECTORS {
            assert!(exp_neg(x).abs_diff(expected) <= EXP_MAX_ERROR, "x = {x}");
        }
    }

    #[test]
    fn ln_matches_high_precision_values() {
        for &(y, expected) in LN_VECTORS {
            assert!(ln(y).abs_diff(expected) <= LN_MAX_ERROR, "y = {y}");
        }
    }

    #[test]
    fn exact_at_the_edges() {
        assert_eq!(exp_neg(0), ONE);
        assert_eq!(ln(ONE), 0);
        assert!(exp_neg(EXP_CUTOFF * ONE - 1) <= 1);
        assert_eq!(exp_neg(EXP_CUTOFF * ONE), 0);
        assert_eq!(exp_neg(u128::MAX), 0);
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(5_000))]

        /// exp(-(a + b)) = exp(-a) * exp(-b)
        #[test]
        fn exp_turns_sums_into_products(a in 0..20 * ONE, b in 0..20 * ONE) {
            let product = if a == 0 { exp_neg(b) } else { mul(exp_neg(a), exp_neg(b)) };
            prop_assert!(exp_neg(a + b).abs_diff(product) <= 3 * EXP_MAX_ERROR + 1);
        }

        /// ln(exp(x)) = x. Uses 1 / exp(-x), as `ln` needs an input of at least 1.
        #[test]
        fn ln_inverts_exp(x in 0..2 * ONE) {
            let y = (u128::MAX / exp_neg(x)).max(ONE);
            // The reciprocal magnifies the relative error of exp(-x) by e^2 < 8.
            prop_assert!(ln(y).abs_diff(x) <= 8 * (EXP_MAX_ERROR + 1) + LN_MAX_ERROR);
        }
    }
}

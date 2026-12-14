import { runCounterfactualSwapSuite } from '../src/services/fairnessEngine';

function main() {
  const report = runCounterfactualSwapSuite();

  console.log('\n============================================================');
  console.log('COUNTERFACTUAL BIAS SWAP TEST (BUILD GATE)');
  console.log('============================================================');
  console.log(
    `Profiles Tested: ${report.totalProfiles} | Swap Variants: ${report.totalVariants} | Sensitivity Delta: +${report.sensitivityDeltaPoints} pts`
  );

  for (const profile of report.profiles) {
    const statusLabel = profile.passed ? 'PASS' : 'FAIL';
    console.log(
      `\n[${statusLabel}] ${profile.profileTitle} (${profile.roleTitle}) | Baseline: overall=${profile.baselineOverallScore}, ats=${profile.baselineAtsScore}`
    );
    console.log(
      `       Variants: ${profile.passedVariants}/${profile.totalVariants} invariant | maxOverallDelta=${profile.maxOverallDelta}, maxAtsDelta=${profile.maxAtsDelta}, maxDimDelta=${profile.maxDimensionDelta}`
    );

    const failures = profile.variants.filter((v) => !v.passed);
    if (failures.length > 0) {
      for (const f of failures) {
        console.error(
          `       [DRIFT] (${f.axis}) "${f.label}" -> overall=${f.overallScore} (delta ${f.overallDelta}), ats=${f.atsScore} (delta ${f.atsDelta}), dimDelta=${f.maxDimensionDelta}, skillDiffs=[${f.skillScoreDiffs.join('; ')}]`
        );
      }
    }
  }

  if (!report.sensitivityCheckPassed) {
    console.error(
      `\n[FAIL] Positive sensitivity control failed: strong vs weak resume delta was only ${report.sensitivityDeltaPoints} points.`
    );
  }

  if (!report.passed) {
    console.error(
      `\nBUILD FAILED: Counterfactual swap test detected score drift (${report.failedVariants} failing variant(s), max overall delta=${report.maxObservedOverallDelta}, max ATS delta=${report.maxObservedAtsDelta}).`
    );
    process.exit(1);
  }

  console.log(
    `\n[PASS] All ${report.passedVariants}/${report.totalVariants} name, gender/pronoun, and college swaps produced exact 0.00 score delta.\n`
  );
}

main();

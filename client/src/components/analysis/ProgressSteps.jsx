import { Fragment } from "react";
import { Check } from "lucide-react";

const steps = ["Choose Mode", "Provide Details", "Analysis"];

export default function ProgressSteps({ currentStep = 1 }) {
  return (
    <ol className="analysis-progress" aria-label="Analysis progress">
      {steps.map((label, index) => {
        const step = index + 1;
        const completed = step < currentStep;
        const active = step === currentStep;
        return (
          <Fragment key={label}>
            <li className={`progress-step${active ? " is-active" : ""}${completed ? " is-complete" : ""}`} aria-current={active ? "step" : undefined}>
              <span className="step-number">{completed ? <Check size={16} strokeWidth={3} /> : step}</span>
              <span className="step-label">{label}</span>
            </li>
            {index < steps.length - 1 && <li className={`progress-connector${completed ? " is-complete" : ""}`} aria-hidden="true" />}
          </Fragment>
        );
      })}
    </ol>
  );
}

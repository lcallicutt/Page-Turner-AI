import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ErrorSummary, Field } from "@/components/planning/field";
import { DynamicListField } from "@/components/planning/dynamic-list-field";
import { SaveStatusIndicator } from "@/components/planning/save-status";
import { WizardProgress } from "@/components/planning/wizard-progress";
import { Input } from "@/components/ui/input";
import { PLANNING_STEP_KEYS, type PlanningStepKey } from "@/lib/planning/steps";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/projects/abc/plan",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("Field", () => {
  it("associates the label, helper text, and error with the control", () => {
    render(
      <Field
        id="whyWriting"
        label="Why are you writing this book?"
        helper="Describe what motivated you."
        required
        error="This answer is required."
      >
        {(props) => <Input {...props} />}
      </Field>,
    );

    const input = screen.getByRole("textbox", { name: /why are you writing/i });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-required", "true");

    // Both the helper text and the error must be reachable from the control.
    const describedBy = input.getAttribute("aria-describedby") ?? "";
    expect(describedBy).toContain("whyWriting-helper");
    expect(describedBy).toContain("whyWriting-error");
  });

  it("marks required and optional fields in words, not just styling", () => {
    const { rerender } = render(
      <Field id="a" label="Required question" required>
        {(props) => <Input {...props} />}
      </Field>,
    );
    expect(screen.getByText("(required)")).toBeInTheDocument();

    rerender(
      <Field id="a" label="Optional question">
        {(props) => <Input {...props} />}
      </Field>,
    );
    expect(screen.getByText("(optional)")).toBeInTheDocument();
  });

  it("omits error wiring when there is no error", () => {
    render(
      <Field id="clean" label="A question">
        {(props) => <Input {...props} />}
      </Field>,
    );
    const input = screen.getByRole("textbox");
    expect(input).not.toHaveAttribute("aria-invalid");
  });
});

describe("ErrorSummary", () => {
  it("announces the problem count and links to each field", () => {
    render(
      <ErrorSummary
        errors={{
          whyWriting: "Share why you're writing.",
          primaryProblem: "Name the problem.",
        }}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("There are 2 answers to fix");
    expect(within(alert).getByRole("link", { name: /share why/i })).toHaveAttribute(
      "href",
      "#whyWriting",
    );
  });

  it("uses singular wording for a single error", () => {
    render(<ErrorSummary errors={{ title: "Add a title." }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("There is 1 answer to fix");
  });

  it("renders nothing when there are no errors", () => {
    const { container } = render(<ErrorSummary errors={{}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("SaveStatusIndicator", () => {
  it("reports each state as text inside a live region", () => {
    const { rerender } = render(<SaveStatusIndicator status="saving" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent(/saving/i);

    rerender(<SaveStatusIndicator status="saved" />);
    expect(screen.getByRole("status")).toHaveTextContent(/saved/i);

    rerender(<SaveStatusIndicator status="unsaved" />);
    expect(screen.getByRole("status")).toHaveTextContent(/unsaved changes/i);

    rerender(<SaveStatusIndicator status="error" />);
    expect(screen.getByRole("status")).toHaveTextContent(/save failed/i);
  });
});

describe("DynamicListField", () => {
  it("labels every row and its remove button distinctly", () => {
    render(
      <DynamicListField
        id="fears"
        label="Fears or concerns"
        values={["Looking incompetent", "Wasting time"]}
        onChange={() => {}}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Fears or concerns 1" })).toHaveValue(
      "Looking incompetent",
    );
    expect(
      screen.getByRole("button", { name: "Remove Fears or concerns 2" }),
    ).toBeInTheDocument();
  });

  it("adds an entry when the add button is used", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();

    render(<DynamicListField id="fears" label="Fears" values={["One"]} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: /add another/i }));
    expect(onChange).toHaveBeenCalledWith(["One", ""]);
  });

  it("removes the right entry", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();

    render(
      <DynamicListField id="fears" label="Fears" values={["One", "Two"]} onChange={onChange} />,
    );

    await user.click(screen.getByRole("button", { name: "Remove Fears 1" }));
    expect(onChange).toHaveBeenCalledWith(["Two"]);
  });
});

describe("WizardProgress", () => {
  const allIncomplete = Object.fromEntries(
    PLANNING_STEP_KEYS.map((key) => [key, false]),
  ) as Record<PlanningStepKey, boolean>;

  it("marks the current step and states completion in text", () => {
    render(
      <WizardProgress
        projectId="abc"
        currentStep="reader-avatar"
        completedSteps={{ ...allIncomplete, "book-vision": true }}
        planningProgress={35}
      />,
    );

    const nav = screen.getByRole("navigation", { name: /planning steps/i });
    expect(within(nav).getByText(/step 2 of 6/i)).toBeInTheDocument();

    const current = within(nav).getByRole("link", { current: "step" });
    expect(current).toHaveTextContent("Reader Avatar");

    // Completion is announced, not merely coloured in.
    expect(within(nav).getByText("Completed")).toBeInTheDocument();
  });

  it("gives the progress bar an accessible description", () => {
    render(
      <WizardProgress
        projectId="abc"
        currentStep="book-vision"
        completedSteps={allIncomplete}
        planningProgress={42}
      />,
    );
    expect(
      screen.getByRole("progressbar", { name: /42 percent complete/i }),
    ).toBeInTheDocument();
  });
});

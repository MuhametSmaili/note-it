import { fireEvent, render, screen } from "@testing-library/react";
import { SelectField } from "../select-field";

const options = [
  { label: "English", value: "eng" },
  { label: "German", value: "deu" },
];

it.each([
  { way: "the list", choose: () => fireEvent.change(screen.getByRole("combobox"), { target: { value: "deu" } }) },
  { way: "the arrows", choose: () => fireEvent.click(screen.getByRole("button", { name: "increment" })) },
])("reports a choice made with $way", ({ choose }) => {
  const onChange = vi.fn<(value: string) => void>();
  render(<SelectField options={options} onChange={onChange} />);

  choose();

  expect(screen.getByRole("combobox")).toHaveValue("deu");
  expect(onChange).toHaveBeenCalledExactlyOnceWith("deu");
});

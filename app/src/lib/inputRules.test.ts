import { describe, expect, it } from "vitest";
import { decimalInput, digitsInput, implausible, nameInput } from "./inputRules";

describe("input rules", () => {
  it("decimals keep one point and limited digits", () => {
    expect(decimalInput("12..5x")).toBe("12.5");
    expect(decimalInput("abc")).toBe("");
    expect(decimalInput("3,75")).toBe("3.75");
    expect(decimalInput("1.2345")).toBe("1.23");
    expect(decimalInput("1234567")).toBe("12345");
    expect(decimalInput("1.2.3")).toBe("1.23");
  });
  it("digits only", () => {
    expect(digitsInput("89-09 106a", 13)).toBe("8909106");
    expect(digitsInput("123456", 3)).toBe("123");
  });
  it("names keep letters in any script, drop symbols and extra spaces", () => {
    expect(nameInput("  Asha<script>!!", 40)).toBe("Ashascript");
    expect(nameInput("ಅಮ್ಮ  ರಾವ್", 40)).toBe("ಅಮ್ಮ ರಾವ್");
    expect(nameInput("Dal-Rice (home)", 40)).toBe("Dal-Rice (home)");
    expect(nameInput("abcdef", 3)).toBe("abc");
  });
  it("flags values a label cannot declare", () => {
    expect(implausible("450", "g", "per_100g")).toBe(true);
    expect(implausible("35", "g", "per_100g")).toBe(false);
    expect(implausible("950", "kcal", "per_100g")).toBe(true);
    expect(implausible("450", "mg", "per_100g")).toBe(false);
    expect(implausible("250", "g", "per_serving")).toBe(false);
    expect(implausible("-1", "g", "per_serving")).toBe(true);
  });
});

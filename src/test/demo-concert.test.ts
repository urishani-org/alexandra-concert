import { describe, expect, it } from "vitest";
import { buildDemo, describeDemo } from "@/lib/demo-concert";

describe("demo explanation", () => {
  it("names the players, the pieces, and the program order in English", () => {
    const text = describeDemo(buildDemo("en"), "en");
    const program = text.split("The program is arranged like this:")[1] ?? "";
    expect(text).toContain("Noa Levi");
    expect(text).toContain("Yonatan Azulay");
    expect(text).toContain("Maya Sharabi");
    expect(text).toContain("Dana and Ido");
    expect(text).toContain("learned with Alexandra");
    expect(program.indexOf("Nocturne")).toBeLessThan(program.indexOf("A Small Lullaby"));
    expect(program.indexOf("A Small Lullaby")).toBeLessThan(program.indexOf("fifteen-minute break"));
    expect(program.indexOf("fifteen-minute break")).toBeLessThan(program.indexOf("Gavotte"));
    expect(program.indexOf("Gavotte")).toBeLessThan(program.indexOf("Hungarian Dance"));
    expect(program.indexOf("Hungarian Dance")).toBeLessThan(program.indexOf("Light on the Stairs"));
    expect(program.indexOf("Light on the Stairs")).toBeLessThan(program.indexOf("A Small Dance for Alexandra"));
    expect(program).toContain("Evening of Roses by Yonatan Azulay is still outside the program");
  });

  it("names the players, the pieces, and the program order in Hebrew", () => {
    const text = describeDemo(buildDemo("he"), "he");
    const program = text.split("התוכנית מסודרת כך:")[1] ?? "";
    expect(text).toContain("נועה לוי");
    expect(text).toContain("יונתן אזולאי");
    expect(text).toContain("מאיה שרעבי");
    expect(text).toContain("דנה ואידו");
    expect(text).toContain("ממה שלמדו אצל אלכסנדרה");
    expect(program.indexOf("נוקטורן")).toBeLessThan(program.indexOf("שיר ערש קטן"));
    expect(program.indexOf("שיר ערש קטן")).toBeLessThan(program.indexOf("הפסקה של רבע שעה"));
    expect(program.indexOf("הפסקה של רבע שעה")).toBeLessThan(program.indexOf("גאבוט"));
    expect(program.indexOf("גאבוט")).toBeLessThan(program.indexOf("מחול הונגרי"));
    expect(program.indexOf("מחול הונגרי")).toBeLessThan(program.indexOf("מדרגות האור"));
    expect(program.indexOf("מדרגות האור")).toBeLessThan(program.indexOf("ריקוד קטן לאלכסנדרה"));
    expect(program).toContain("ערב של שושנים של יונתן אזולאי עדיין מחוץ לתוכנית");
  });
});

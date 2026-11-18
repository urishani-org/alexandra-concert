import { describe, expect, it } from "vitest";
import { describeDemo } from "@/lib/demo-concert";
import { en, he } from "@/lib/messages";

describe("demo explanation", () => {
  it("describes lists and a program without naming pieces", () => {
    const text = describeDemo("en");
    expect(text).toContain("lists for several (fictitious) people");
    expect(text).toContain("some classical, some original, and some learned with Alexandra");
    expect(text).toContain("arranged together in a program");
    expect(text).toContain("play with the shape of the program");
    expect(text).toContain("cannot be saved");
    expect(text).not.toContain("Nocturne");
    expect(text).not.toContain("Chopin");
  });

  it("stays in Hebrew without piece titles", () => {
    const text = describeDemo("he");
    expect(text).toContain("רשימות של כמה אנשים");
    expect(text).toContain("חלקן קלאסיות, חלקן עצמאיות, וחלקן נלמדו אצל אלכסנדרה");
    expect(text).toContain("משולבות בתוך תכנית");
    expect(text).toContain("לשנות את מבנה התכנית");
    expect(text).not.toContain("משחק");
    expect(text).toContain("אי אפשר לשמור");
    expect(text).not.toMatch(/[A-Za-z]/);
    expect(text).not.toContain("נוקטורן");
  });
});

describe("general explanation", () => {
  it("talks about the group and the assistant credits", () => {
    expect(en.explainBody).toContain("members of the group");
    expect(en.explainBody).toContain("identification of the pieces");
    expect(en.explainBody).toContain("accuracy of the texts");
    expect(en.explainBody).toContain("credits");
    expect(he.explainBody).toContain("חברי הקבוצה");
    expect(he.explainBody).toContain("תכנית");
    expect(he.explainBody).not.toContain("משחק");
    expect(he.explainBody).toContain("דיוק הזיהוי של היצירות");
    expect(he.explainBody).toContain("דיוק הטקסטים");
    expect(he.explainBody).toContain("קרדיטים");
    expect(he.explainBody).not.toMatch(/[A-Za-z]/);
  });
});

import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

export interface DoctorVisitReportPayload {
  guardianId: string;
  guardianName: string;
  guardianTimezone: string;
  dateFrom: string;
  dateTo: string;
  generatedAtUtc: string;
  lang: "en" | "bn";
  includedSections: string[];
  omittedCategories: string[];
  medicines?: {
    label: string;
    genericName: string;
    dosage: string;
    reminderTime: string;
    instructions: string;
    source: string;
  }[];
  confirmations?: {
    localDate: string;
    label: string;
    status: string;
    scheduledTime: string;
    confirmedAtUtc: string | null;
    source: string;
  }[];
  readings?: {
    localDate: string;
    value: string;
    unit: string;
    context: string;
    recordedAtUtc: string;
    source: string;
  }[];
  allergies?: {
    bloodGroup: string;
    allergies: string[];
    conditions: string[];
    source: string;
  };
  symptoms?: {
    localDate: string;
    mood: string;
    symptomCode: string;
    note: string;
    source: string;
  }[];
  prescriptions?: {
    title: string;
    date: string;
    provider: string;
    notes: string;
    source: string;
  }[];
  clinicianNotes?: string;
  questions?: string[];
}

function resolveBengaliFontPath(): string | null {
  const bundled = path.join(
    process.cwd(),
    "public",
    "fonts",
    "NotoSansBengali-Regular.ttf"
  );
  try {
    if (fs.existsSync(bundled) && fs.statSync(bundled).size > 40_000) {
      return bundled;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Generates a genuine multi-page PDF Buffer with embedded Bengali-capable TrueType font.
 * Strictly identifies record sources (parent-reported vs clinician documents), date ranges,
 * omissions, units, and never includes diagnoses or treatment advice.
 */
export async function generateDoctorVisitPdfBuffer(
  report: DoctorVisitReportPayload
): Promise<{ buffer: Buffer; embeddedBengaliFont: boolean }> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      bufferPages: true,
      info: {
        Title: `Shongi Doctor Visit Summary — ${report.guardianName}`,
        Author: "Shongi Family Care",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () =>
      resolve({
        buffer: Buffer.concat(chunks),
        embeddedBengaliFont,
      })
    );

    const fontPath = resolveBengaliFontPath();
    let embeddedBengaliFont = false;
    if (fontPath) {
      doc.registerFont("ShongiUnicode", fontPath);
      doc.font("ShongiUnicode");
      embeddedBengaliFont = true;
    }

    const isBn = report.lang === "bn";
    const accent = "#FF5900";
    const ink = "#191919";
    const muted = "#626262";

    const ensureSpace = (minHeight = 90) => {
      if (doc.y + minHeight > doc.page.height - 64) {
        doc.addPage();
        if (embeddedBengaliFont) doc.font("ShongiUnicode");
      }
    };

    const drawSectionHeader = (titleEn: string, titleBn: string) => {
      ensureSpace(80);
      doc.moveDown(0.7);
      doc
        .fillColor(accent)
        .fontSize(13)
        .text(isBn ? `${titleBn} (${titleEn})` : `${titleEn} · ${titleBn}`);
      doc
        .moveTo(48, doc.y + 2)
        .lineTo(doc.page.width - 48, doc.y + 2)
        .strokeColor("#EAEAEA")
        .lineWidth(1)
        .stroke();
      doc.moveDown(0.4);
      doc.fillColor(ink).fontSize(10.5);
    };

    // Header Banner
    doc
      .fillColor(accent)
      .fontSize(11)
      .text(
        isBn
          ? "সঙ্গী · ডাক্তার সাক্ষাতের প্রস্তুতি সারাংশ"
          : "SHONGI · DOCTOR VISIT PREPARATION SUMMARY"
      );
    doc
      .fillColor(ink)
      .fontSize(20)
      .text(report.guardianName);
    doc
      .fillColor(muted)
      .fontSize(10)
      .text(
        isBn
          ? `তারিখের সীমা: ${report.dateFrom} থেকে ${report.dateTo} · সময় অঞ্চল: ${report.guardianTimezone}`
          : `Date range: ${report.dateFrom} to ${report.dateTo} · Parent timezone: ${report.guardianTimezone}`
      );
    doc.text(
      isBn
        ? `প্রস্তুতের সময় (UTC): ${report.generatedAtUtc}`
        : `Prepared at (UTC): ${report.generatedAtUtc}`
    );

    // Honesty & non-diagnostic notice
    doc.moveDown(0.5);
    doc
      .fillColor("#7F1D1D")
      .fontSize(9.5)
      .text(
        isBn
          ? "বিশেষ দ্রষ্টব্য: এই সারাংশটি শুধুমাত্র অনুমোদিত ও নথিভুক্ত তথ্যের সংকলন। এতে কোনো রোগ নির্ণয় বা চিকিৎসা পরামর্শ নেই। প্রতিটি তথ্যের উৎস পাশে উল্লেখ আছে।"
          : "Notice: This summary compiles authorized records only and does not provide medical diagnoses or treatment advice. Each item identifies whether it is parent-reported or from a clinician document."
      );

    if (report.omittedCategories.length > 0) {
      doc.moveDown(0.3);
      doc
        .fillColor(muted)
        .fontSize(9.5)
        .text(
          isBn
            ? `অনুমতি বা নির্বাচনের কারণে বাদ পড়া বিভাগ: ${report.omittedCategories.join(", ")}`
            : `Omitted (not shared or not selected): ${report.omittedCategories.join(", ")}`
        );
    }

    // 1. Active Medicines
    if (report.medicines) {
      drawSectionHeader("Active Medicine Schedules", "চলমান ওষুধের তালিকা");
      if (report.medicines.length === 0) {
        doc.fillColor(muted).text(isBn ? "কোনো ওষুধ নথিভুক্ত নেই।" : "No active schedules recorded.");
      } else {
        for (const m of report.medicines) {
          ensureSpace(45);
          doc
            .fillColor(ink)
            .text(
              `- ${m.label}${m.genericName ? ` (${m.genericName})` : ""} — ${m.dosage} · ${m.reminderTime}`
            );
          if (m.instructions) {
            doc.fillColor(muted).fontSize(9.5).text(`   ${m.instructions} [${m.source}]`);
          } else {
            doc.fillColor(muted).fontSize(9).text(`   Source: ${m.source}`);
          }
          doc.fontSize(10.5);
        }
      }
    }

    // 2. Dose Confirmations
    if (report.confirmations) {
      drawSectionHeader("Dose Confirmation Log", "ওষুধ গ্রহণের নিশ্চিতকরণ");
      if (report.confirmations.length === 0) {
        doc.fillColor(muted).text(isBn ? "এই সময়ে কোনো ডোজ রেকর্ড নেই।" : "No dose entries in this date range.");
      } else {
        for (const c of report.confirmations) {
          ensureSpace(26);
          doc
            .fillColor(ink)
            .fontSize(9.5)
            .text(
              `- ${c.localDate} · ${c.scheduledTime} — ${c.label}: ${c.status} (${c.source})`
            );
        }
      }
    }

    // 3. Readings (Blood Sugar etc. with explicit units)
    if (report.readings) {
      drawSectionHeader("Measurements & Readings", "পরিমাপ ও ব্লাড সুগার রিডিং");
      if (report.readings.length === 0) {
        doc.fillColor(muted).text(isBn ? "এই সময়ে কোনো রিডিং নথিভুক্ত নেই।" : "No readings recorded in this date range.");
      } else {
        for (const r of report.readings) {
          ensureSpace(26);
          doc
            .fillColor(ink)
            .fontSize(9.5)
            .text(
              `- ${r.localDate} — ${r.value} ${r.unit} (${r.context}) [${r.source}]`
            );
        }
      }
    }

    // 4. Known Allergies & Medical Profile
    if (report.allergies) {
      drawSectionHeader("Allergies & Known Conditions", "অ্যালার্জি ও পরিচিত অবস্থা");
      doc
        .fillColor(ink)
        .fontSize(10)
        .text(
          `${isBn ? "রক্তের গ্রুপ:" : "Blood group:"} ${report.allergies.bloodGroup || (isBn ? "উল্লেখ নেই" : "Not specified")}`
        );
      doc.text(
        `${isBn ? "অ্যালার্জি:" : "Allergies:"} ${report.allergies.allergies.length > 0 ? report.allergies.allergies.join(", ") : isBn ? "উল্লেখ নেই" : "None listed"}`
      );
      doc.text(
        `${isBn ? "অবস্থা:" : "Conditions:"} ${report.allergies.conditions.length > 0 ? report.allergies.conditions.join(", ") : isBn ? "উল্লেখ নেই" : "None listed"}`
      );
      doc.fillColor(muted).fontSize(9).text(`Source: ${report.allergies.source}`);
    }

    // 5. Recorded Symptoms / Check-ins
    if (report.symptoms) {
      drawSectionHeader("Recorded Symptoms & Check-ins", "নথিভুক্ত উপসর্গ ও খোঁজ");
      if (report.symptoms.length === 0) {
        doc.fillColor(muted).text(isBn ? "এই সময়ে কোনো উপসর্গ নথিভুক্ত নেই।" : "No check-ins or symptoms recorded in this range.");
      } else {
        for (const s of report.symptoms) {
          ensureSpace(28);
          doc
            .fillColor(ink)
            .fontSize(9.5)
            .text(
              `- ${s.localDate} — ${s.symptomCode || s.mood || "Check-in"}${s.note ? `: ${s.note}` : ""} [${s.source}]`
            );
        }
      }
    }

    // 6. Prior Prescriptions & Clinician Documents
    if (report.prescriptions) {
      drawSectionHeader("Clinician Documents & Prescriptions", "প্রেসক্রিপশন ও ডাক্তারি নথি");
      if (report.prescriptions.length === 0) {
        doc.fillColor(muted).text(isBn ? "কোনো শেয়ারকৃত নথি নেই।" : "No shared clinician documents selected.");
      } else {
        for (const docItem of report.prescriptions) {
          ensureSpace(34);
          doc
            .fillColor(ink)
            .fontSize(9.5)
            .text(
              `- ${docItem.date || "Undated"} — ${docItem.title}${docItem.provider ? ` (${docItem.provider})` : ""} [${docItem.source}]`
            );
          if (docItem.notes) {
            doc.fillColor(muted).text(`   ${docItem.notes}`);
          }
        }
      }
    }

    // 7. Clinician Notes & Family Questions
    if (report.clinicianNotes?.trim() || (report.questions && report.questions.length > 0)) {
      drawSectionHeader("Questions & Visit Notes", "ডাক্তারের জন্য প্রশ্নাবলি ও নোট");
      if (report.clinicianNotes?.trim()) {
        doc.fillColor(ink).fontSize(10).text(report.clinicianNotes.trim());
        doc.moveDown(0.3);
      }
      for (const q of report.questions ?? []) {
        ensureSpace(24);
        doc.fillColor(ink).fontSize(10).text(`- ${q}`);
      }
    }

    // Page footers with page numbers across all pages (lineBreak:false prevents extra blank pages!)
    const pageRange = doc.bufferedPageRange();
    for (let i = pageRange.start; i < pageRange.start + pageRange.count; i++) {
      doc.switchToPage(i);
      if (embeddedBengaliFont) doc.font("ShongiUnicode");
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .fillColor(muted)
        .fontSize(8.5)
        .text(
          isBn
            ? `সঙ্গী · ${report.guardianName} · পৃষ্ঠা ${i + 1} / ${pageRange.count}`
            : `Shongi · ${report.guardianName} · Page ${i + 1} of ${pageRange.count}`,
          48,
          doc.page.height - 32,
          { align: "center", width: doc.page.width - 96, lineBreak: false }
        );
      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}

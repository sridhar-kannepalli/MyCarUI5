const express = require("express");
const path    = require("path");
const fs      = require("fs");
const { parse }     = require("csv-parse/sync");
const { stringify } = require("csv-stringify/sync");

const app      = express();
const PORT     = 3000;
const CSV_PATH = path.resolve(__dirname, "..", "MyCar", "MyCarLog.csv");

app.use(express.json());
app.use(express.static(path.join(__dirname, "webapp")));

// GET /api/log — return all rows as JSON
app.get("/api/log", (req, res) => {
    try {
        const content = fs.readFileSync(CSV_PATH, "utf8");
        const records = parse(content, {
            columns: true, skip_empty_lines: true,
            trim: true, relax_quotes: true
        });
        res.json(records);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// POST /api/fillup — append a new row
app.post("/api/fillup", (req, res) => {
    try {
        const newRow  = req.body;
        const content = fs.readFileSync(CSV_PATH, "utf8");
        const records = parse(content, {
            columns: true, skip_empty_lines: true,
            trim: true, relax_quotes: true
        });

        const maxId   = records.reduce((max, r) => Math.max(max, parseInt(r.ID) || 0), 0);
        const columns = Object.keys(records[0]);

        const orderedRow = {};
        columns.forEach(col => {
            orderedRow[col] = newRow[col] !== undefined ? String(newRow[col]) : "";
        });
        orderedRow.ID = String(maxId + 1);

        records.push(orderedRow);
        fs.writeFileSync(CSV_PATH, stringify(records, { header: true, columns }));
        res.json({ success: true, id: orderedRow.ID });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

app.listen(PORT, () => {
    console.log(`\nMyCar UI5 Dashboard → http://localhost:${PORT}\n`);
});

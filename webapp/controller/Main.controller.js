sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/CustomListItem",
    "sap/m/VBox",
    "sap/m/HBox",
    "sap/m/Label",
    "sap/ui/core/Icon",
    "sap/ui/core/Fragment",
    "sap/ui/core/HTML"
], function (
    Controller, JSONModel, MessageToast, MessageBox,
    CustomListItem, VBox, HBox, Label, Icon, Fragment, HTML
) {
    "use strict";

    // Chart row config — Rabobank colours: Orange #FF6200 | Dark Blue #003D7C | Mid Blue #0065BD
    var ROW_CHART_CONFIG = [
        { col: "L100km",      unit: "L/100km", title: "Fuel Consumption",         type: "line",  color: "#FF6200" },
        { col: "Distance",    unit: "km",      title: "Distance Between Fill-ups", type: "line",  color: "#0065BD" },
        { col: "Quantity",    unit: "L",       title: "Quantity Per Fill-up",      type: "line",  color: "#FF8C42" },
        { col: "Unit_Price",  unit: "$/L",     title: "Fuel Price Per Litre",      type: "line",  color: "#003D7C" },
        { col: null,          unit: "fills",   title: "Fill-ups Per Month",        type: "bar",   color: "#0065BD", monthlyCol: "fillup_count" },
        { col: "Cost_per_km", unit: "$/km",    title: "Fuel Cost Per km",          type: "line",  color: "#FF6200" },
        { col: "Total_Cost",  unit: "$",       title: "Fill-up Cost Over Time",    type: "line",  color: "#003D7C" },
        { col: null,          unit: "$",       title: "Fuel Cost Per Month",       type: "bar",   color: "#FF6200", monthlyCol: "total_cost" }
    ];

    var _chartInstance = null;   // Chart.js instance

    return Controller.extend("mycar.controller.Main", {

        // ── Lifecycle ───────────────────────────────────────────────────────────
        onInit: function () {
            this._rawData        = [];
            this._trendData      = [];
            this._monthlyData    = [];
            this._selectedRowIdx = 0;
            this._oAddFillupDialog = null;
            this._sFragId        = null;

            this.getView().setModel(new JSONModel({ rows: [] }), "statsModel");
            this._loadData();
        },

        // ── Data Loading ────────────────────────────────────────────────────────
        _loadData: function () {
            var that = this;
            fetch("/api/log")
                .then(function (r) { return r.json(); })
                .then(function (records) {
                    that._rawData = that._normalise(records);
                    that._applyPeriod("AllTime");
                })
                .catch(function (err) {
                    MessageBox.error("Failed to load data: " + err.message);
                });
        },

        _normalise: function (records) {
            var typeMap = { "Fuel Record": "Fuel", "Service Record": "Service", "Repair Record": "Repair" };
            return records.map(function (r) {
                var day  = parseInt(r.DAY)   || 1;
                var mon  = parseInt(r.MONTH) || 1;
                var yr   = parseInt(r.YEAR)  || 2000;
                var date = new Date(yr, mon - 1, day);
                var qty  = parseFloat(r.QTY)           || 0;
                var dist = parseFloat(r.DISTANCE)      || 0;
                var cons = parseFloat(r.CONSUMPTION)   || 0;
                var cost = parseFloat(r["TOTAL COST"]) || 0;
                var odo  = parseFloat(r.ODO)           || 0;
                return {
                    ID: r.ID, Date: date,
                    DateStr: date.toLocaleDateString("en-AU", { year: "numeric", month: "short", day: "numeric" }),
                    Type: typeMap[r.SERVICE_TYPE] || r.SERVICE_TYPE || "Fuel",
                    SERVICE_TYPE: r.SERVICE_TYPE,
                    Odometer: odo, Quantity: qty, Total_Cost: cost,
                    Distance: dist, Consumption: cons,
                    Partial_Fill: parseInt(r.PARTIAL_FILL) || 0,
                    Missed_Fill:  parseInt(r.MISSED_FILL)  || 0,
                    Octane: r.OCTANE || "", Fuel_Brand: r["FUEL BRAND"] || "",
                    Filling_Station: r["FILLING STATION"] || "", Notes: r.NOTES || "",
                    Vehicle: r.VEHICLE || "MyCar",
                    Unit_Price: qty > 0 ? cost / qty : 0,
                    Efficiency: cons > 0 ? cons : null,
                    L100km:     cons > 0 ? (100 / cons) : null,
                    Cost_per_km: dist > 0 ? cost / dist : null
                };
            }).sort(function (a, b) { return a.Date - b.Date; });
        },

        // ── Period Filtering ────────────────────────────────────────────────────
        _applyPeriod: function (period, startDate, endDate) {
            this._renderAll(this._filterByPeriod(this._rawData, period, startDate, endDate));
        },

        _filterByPeriod: function (data, period, startDate, endDate) {
            if (period === "AllTime") return data;
            var today = new Date(), start, end = today;
            if (period === "ThisMonth") {
                start = new Date(today.getFullYear(), today.getMonth(), 1);
            } else if (period === "LastMonth") {
                var fom = new Date(today.getFullYear(), today.getMonth(), 1);
                start = new Date(fom.getFullYear(), fom.getMonth() - 1, 1);
                end   = new Date(fom.getTime() - 86400000);
            } else if (period === "ThisYear") {
                start = new Date(today.getFullYear(), 0, 1);
            } else if (period === "Custom" && startDate && endDate) {
                start = startDate; end = endDate;
            } else {
                return data;
            }
            return data.filter(function (r) { return r.Date >= start && r.Date <= end; });
        },

        // ── Stat Helpers ────────────────────────────────────────────────────────
        _fuel:    function (d) { return d.filter(function (r) { return r.Type === "Fuel"; }); },
        _fuelEff: function (d) { return this._fuel(d).filter(function (r) { return r.Efficiency && r.Efficiency > 0; }); },
        _fullFills: function (d) { return this._fuel(d).filter(function (r) { return r.Partial_Fill === 0 && r.Distance > 0; }); },
        _totalDist: function (d) { return this._fuel(d).reduce(function (s, r) { return s + (r.Distance > 0 ? r.Distance : 0); }, 0); },

        _computeOverview: function (data) {
            var fe = this._fuelEff(data);
            if (!fe.length) return { avgEff: null, fuelCostKm: null, runCostKm: null };
            var avgEff   = fe.reduce(function (s, r) { return s + (100 / r.Efficiency); }, 0) / fe.length;
            var td       = this._totalDist(data);
            var fuelCost = this._fuel(data).reduce(function (s, r) { return s + r.Total_Cost; }, 0);
            var allCost  = data.reduce(function (s, r) { return s + r.Total_Cost; }, 0);
            return {
                avgEff:     avgEff,
                fuelCostKm: td > 0 ? fuelCost / td : null,
                runCostKm:  td > 0 ? allCost  / td : null
            };
        },

        _computeTableStats: function (data) {
            var fa = this._fuel(data), fe = this._fuelEff(data), ff = this._fullFills(data);
            if (!fa.length) return [];
            var td    = this._totalDist(data);
            var fc    = fa.reduce(function (s, r) { return s + r.Total_Cost; }, 0);
            var dates = fa.map(function (r) { return r.Date; }).sort(function (a, b) { return a - b; });
            var days  = Math.max((dates[dates.length - 1] - dates[0]) / 86400000, 1);
            var mos   = days / 30.44;
            var avgEff  = fe.length ? fe.reduce(function (s, r) { return s + (100 / r.Efficiency); }, 0) / fe.length : null;
            var avgDist = ff.length ? ff.reduce(function (s, r) { return s + r.Distance; }, 0) / ff.length : null;
            var avgQty  = fa.reduce(function (s, r) { return s + r.Quantity; }, 0) / fa.length;
            var avgPrc  = fa.reduce(function (s, r) { return s + r.Unit_Price; }, 0) / fa.length;
            return [
                { metric: "Avg Fuel Efficiency",       value: avgEff  !== null ? avgEff.toFixed(2) + " L/100km" : "—" },
                { metric: "Distance Between Fill-ups", value: avgDist !== null ? Math.round(avgDist) + " km" : "—" },
                { metric: "Qty Per Fill-up",           value: avgQty.toFixed(1) + " L" },
                { metric: "Avg Price / Ltr",           value: "$" + avgPrc.toFixed(3) },
                { metric: "Fill-ups per Month",        value: (fa.length / mos).toFixed(1) },
                { metric: "Fuel Cost / km",            value: td > 0 ? "$" + (fc / td).toFixed(3) : "—" },
                { metric: "Fuel Cost / day",           value: "$" + (fc / days).toFixed(2) },
                { metric: "Fuel Cost / month",         value: "$" + Math.round(fc / mos) }
            ];
        },

        _computeTrend: function (data) {
            return this._fuelEff(data).map(function (r) {
                return {
                    Date: r.DateStr, L100km: r.L100km,
                    Unit_Price: r.Unit_Price, Total_Cost: r.Total_Cost,
                    Quantity: r.Quantity, Distance: r.Distance,
                    Cost_per_km: r.Distance > 0 ? r.Total_Cost / r.Distance : null
                };
            });
        },

        _computeMonthly: function (data) {
            var map = {};
            this._fuel(data).forEach(function (r) {
                var key = r.Date.getFullYear() + "-" + String(r.Date.getMonth() + 1).padStart(2, "0");
                if (!map[key]) map[key] = { Month: key, fillup_count: 0, total_cost: 0 };
                map[key].fillup_count++;
                map[key].total_cost += r.Total_Cost;
            });
            return Object.values(map).sort(function (a, b) { return a.Month.localeCompare(b.Month); });
        },

        // ── Master Render ────────────────────────────────────────────────────────
        _renderAll: function (data) {
            this._trendData   = this._computeTrend(data);
            this._monthlyData = this._computeMonthly(data);
            this._renderHeader(data);
            this._renderStatsTable(data);
            this._renderChart(this._selectedRowIdx);
            this._renderActivity(data);
        },

        _renderHeader: function (data) {
            if (data.length) this.byId("vehicleTitle").setText(data[0].Vehicle);
            var ov = this._computeOverview(data);
            this.byId("kpiEfficiency").setText(ov.avgEff     !== null ? ov.avgEff.toFixed(2)           : "—");
            this.byId("kpiFuelCost"  ).setText(ov.fuelCostKm !== null ? "$" + ov.fuelCostKm.toFixed(3) : "—");
            this.byId("kpiRunCost"   ).setText(ov.runCostKm  !== null ? "$" + ov.runCostKm.toFixed(3)  : "—");
            this.byId("snappedEfficiency").setText("Efficiency: " + (ov.avgEff     !== null ? ov.avgEff.toFixed(2) + " L/100km"           : "—"));
            this.byId("snappedFuelCost"  ).setText("  ·  Fuel: " + (ov.fuelCostKm !== null ? "$" + ov.fuelCostKm.toFixed(3) + " /km"     : "—"));
            this.byId("snappedRunCost"   ).setText("  ·  Running: " + (ov.runCostKm  !== null ? "$" + ov.runCostKm.toFixed(3)  + " /km"  : "—"));
        },

        _renderStatsTable: function (data) {
            var rows = this._computeTableStats(data);
            this.getView().getModel("statsModel").setProperty("/rows", rows);
            var oTable = this.byId("statsTable");
            var that = this;
            setTimeout(function () {
                var items = oTable.getItems();
                if (items.length) oTable.setSelectedItem(items[that._selectedRowIdx] || items[0]);
            }, 150);
        },

        // ── Chart.js Chart ───────────────────────────────────────────────────────
        _ensureCanvas: function () {
            var oContainer = this.byId("chartContainer");
            if (!document.getElementById("mycarChartCanvas")) {
                var oHTML = new HTML({
                    content: '<canvas id="mycarChartCanvas" style="width:100%;height:370px;"></canvas>'
                });
                oContainer.addItem(oHTML);
            }
        },

        _renderChart: function (rowIdx) {
            var that = this;
            var cfg  = ROW_CHART_CONFIG[rowIdx];

            this.byId("chartTitle").setText(cfg.title + "  (" + cfg.unit + ")");

            // Defer until canvas is in DOM
            setTimeout(function () {
                that._ensureCanvas();
                setTimeout(function () {
                    var canvas = document.getElementById("mycarChartCanvas");
                    if (!canvas) return;

                    var labels, values;
                    if (cfg.col === null) {
                        labels = that._monthlyData.map(function (r) { return r.Month; });
                        values = that._monthlyData.map(function (r) { return r[cfg.monthlyCol]; });
                    } else {
                        labels = that._trendData.map(function (r) { return r.Date; });
                        values = that._trendData.map(function (r) { return r[cfg.col]; });
                    }

                    if (_chartInstance) { _chartInstance.destroy(); }

                    _chartInstance = new Chart(canvas, {
                        type: cfg.type,
                        data: {
                            labels: labels,
                            datasets: [{
                                label: cfg.unit,
                                data: values,
                                borderColor: cfg.color,
                                backgroundColor: cfg.type === "bar"
                                    ? cfg.color + "99"
                                    : cfg.color + "22",
                                borderWidth: 2,
                                pointBackgroundColor: cfg.color,
                                pointRadius: 4,
                                tension: 0.3,
                                fill: cfg.type !== "bar"
                            }]
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: {
                                legend: { display: false },
                                tooltip: {
                                    backgroundColor: "#003D7C",
                                    titleColor: "#FFFFFF",
                                    bodyColor: "#FF6200",
                                    borderColor: "#FF6200",
                                    borderWidth: 1
                                }
                            },
                            scales: {
                                x: {
                                    ticks: { color: "#5A6A7A", maxTicksLimit: 10 },
                                    grid:  { color: "rgba(0, 61, 124, 0.07)" }
                                },
                                y: {
                                    ticks: { color: "#5A6A7A" },
                                    grid:  { color: "rgba(0, 61, 124, 0.07)" }
                                }
                            }
                        }
                    });
                }, 50);
            }, 0);
        },

        // ── Activity List ─────────────────────────────────────────────────────────
        _renderActivity: function (data) {
            var oList = this.byId("activityList");
            oList.removeAllItems();

            var iconMap = {
                Fuel:    { src: "sap-icon://fuel-pump",         color: "#FF6200" },
                Service: { src: "sap-icon://wrench",            color: "#003D7C" },
                Repair:  { src: "sap-icon://tools-opportunity", color: "#0065BD" }
            };

            data.slice().sort(function (a, b) { return b.Date - a.Date; }).slice(0, 15)
                .forEach(function (row) {
                    var cfg    = iconMap[row.Type] || { src: "sap-icon://activities", color: "#e2e8f0" };
                    var badge  = row.Type === "Fuel" && row.Partial_Fill === 1 ? " (Partial)" : "";
                    var detail = row.Type === "Fuel"
                        ? row.Quantity.toFixed(1) + " L  ·  $" + row.Total_Cost.toFixed(2)
                        : "$" + row.Total_Cost.toFixed(2);

                    var oItem = new CustomListItem();
                    var oHBox = new HBox({ alignItems: "Center", class: "mycarActivityItem" });
                    var oIcon = new Icon({ src: cfg.src, size: "1.5rem", color: cfg.color, class: "mycarActivityIcon" });
                    var oInfo = new VBox({
                        items: [
                            new HBox({
                                items: [
                                    new Label({ text: row.Type + badge, design: "Bold" }),
                                    new Label({ text: "\u00a0\u00a0" + row.DateStr, class: "mycarActivityDate" })
                                ]
                            }),
                            new Label({ text: detail })
                        ]
                    });
                    oHBox.addItem(oIcon);
                    oHBox.addItem(oInfo);
                    oItem.addContent(oHBox);
                    oList.addItem(oItem);
                });
        },

        // ── Event Handlers ────────────────────────────────────────────────────────
        onPeriodChange: function (oEvent) {
            var key = oEvent.getSource().getSelectedKey();
            this.byId("customDateBox").setVisible(key === "Custom");
            if (key !== "Custom") this._applyPeriod(key);
        },

        onApplyCustomDate: function () {
            var s = this.byId("startDate").getValue();
            var e = this.byId("endDate").getValue();
            if (!s || !e) { MessageToast.show("Select both dates."); return; }
            this._applyPeriod("Custom", new Date(s), new Date(e));
        },

        onStatsRowSelect: function (oEvent) {
            var oTable = this.byId("statsTable");
            var oItem  = oEvent.getParameter("listItem");
            var idx    = oTable.indexOfItem(oItem);
            if (idx >= 0) { this._selectedRowIdx = idx; this._renderChart(idx); }
        },

        // ── Add Fill-up Dialog ─────────────────────────────────────────────────────
        onAddFillup: function () {
            var that = this;
            var sFragId = this.getView().getId() + "--fillupFrag";
            if (!this._oAddFillupDialog) {
                Fragment.load({ id: sFragId, name: "mycar.fragment.AddFillup", controller: this })
                    .then(function (oDialog) {
                        that._sFragId = sFragId;
                        that._oAddFillupDialog = oDialog;
                        that.getView().addDependent(oDialog);
                        that._resetDialog();
                        oDialog.open();
                    });
            } else {
                this._resetDialog();
                this._oAddFillupDialog.open();
            }
        },

        _fc: function (id) { return Fragment.byId(this._sFragId, id); },

        _resetDialog: function () {
            this._fc("dlgType").setSelectedKey("Fuel Record");
            ["dlgDate", "dlgOdo", "dlgCost", "dlgQty", "dlgDist",
             "dlgCons", "dlgOctane", "dlgBrand", "dlgStation", "dlgNotes"]
                .forEach(function (id) { this._fc(id).setValue(""); }, this);
            this._fc("dlgPartial").setSelected(false);
            this._fc("dlgMissed").setSelected(false);
            this._setFuelFieldsVisible(true);
        },

        _fuelFieldIds: [
            "dlgQtyLabel", "dlgQty", "dlgDistLabel", "dlgDist",
            "dlgConsLabel", "dlgCons", "dlgOctaneLabel", "dlgOctane",
            "dlgBrandLabel", "dlgBrand", "dlgStationLabel", "dlgStation",
            "dlgPartialLabel", "dlgPartial", "dlgMissedLabel", "dlgMissed"
        ],

        _setFuelFieldsVisible: function (bVisible) {
            var that = this;
            this._fuelFieldIds.forEach(function (id) {
                var c = that._fc(id);
                if (c) c.setVisible(bVisible);
            });
        },

        onDialogTypeChange: function (oEvent) {
            this._setFuelFieldsVisible(oEvent.getSource().getSelectedKey() === "Fuel Record");
        },

        onSaveFillup: function () {
            var type = this._fc("dlgType").getSelectedKey();
            var date = this._fc("dlgDate").getValue();
            var odo  = this._fc("dlgOdo").getValue();
            var cost = this._fc("dlgCost").getValue();
            if (!date || !odo || !cost) { MessageToast.show("Please fill in Date, Odometer and Total Cost."); return; }

            var p    = date.split("-");
            var qty  = this._fc("dlgQty").getValue()  || "0";
            var dist = this._fc("dlgDist").getValue() || "0";
            var cons = this._fc("dlgCons").getValue();
            if (!cons && parseFloat(qty) > 0 && parseFloat(dist) > 0) {
                cons = (parseFloat(dist) / parseFloat(qty)).toFixed(2);
            }
            var isFuel  = type === "Fuel Record";
            var vehicle = this._rawData.length ? this._rawData[0].Vehicle : "MyCar";

            var newRow = {
                VEHICLE: vehicle, ODO: odo,
                QTY: isFuel ? qty : "0",
                PARTIAL_FILL: this._fc("dlgPartial").getSelected() ? "1" : "0",
                MISSED_FILL:  this._fc("dlgMissed").getSelected()  ? "1" : "0",
                "TOTAL COST": cost,
                DISTANCE:     isFuel ? dist : "0",
                CONSUMPTION:  isFuel ? (cons || "0") : "0",
                OCTANE:           this._fc("dlgOctane").getValue()  || "0",
                "FUEL BRAND":     this._fc("dlgBrand").getValue()   || "",
                "FILLING STATION": this._fc("dlgStation").getValue() || "",
                NOTES:        this._fc("dlgNotes").getValue() || "",
                DAY: p[2], MONTH: p[1], YEAR: p[0],
                "RECEIPT PATH": "", TYPE: "0", SERVICE_TYPE: type
            };

            var that = this;
            fetch("/api/fillup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newRow)
            })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res.success) {
                    MessageToast.show("Entry saved (ID " + res.id + ").");
                    that._oAddFillupDialog.close();
                    that._loadData();
                } else {
                    MessageBox.error("Save failed: " + (res.error || "Unknown"));
                }
            })
            .catch(function (err) { MessageBox.error("Save failed: " + err.message); });
        },

        onCancelFillup: function () { this._oAddFillupDialog.close(); }
    });
});

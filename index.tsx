import { Chart } from "chart.js/auto";

// --- Google Sheets API Config ---
// As requested, using the Google Sheets API as the data source.
const API_KEY = 'AIzaSyDiwby9_xPcpkEb0rBgLWNQUpImq1pPqsA'; // User-provided key
const SHEET_ID = '1T3IdQSAgRxaoxoWDcy8bXmqUyDo7RhYq77r0jBiMdUw';
const HISTORICAL_RANGE = 'Sheet1!A2:B';
const CURRENT_PRICE_CELL = 'Sheet1!D1';

// --- DOM Elements ---
const form = document.getElementById('calculator-form') as HTMLFormElement;
const monthlyInvestmentEl = document.getElementById('monthlyInvestment') as HTMLInputElement;
const monthsEl = document.getElementById('months') as HTMLInputElement;
const calculateBtn = document.getElementById('calculate-button') as HTMLButtonElement;
const loader = document.getElementById('loader') as HTMLDivElement;
const errorMessageEl = document.getElementById('error-message') as HTMLDivElement;

const totalInvestedEl = document.getElementById('totalInvested') as HTMLDivElement;
const currentValueEl = document.getElementById('currentValue') as HTMLDivElement;
const totalBtcEl = document.getElementById('totalBtc') as HTMLDivElement;

const chartCanvas = document.getElementById('dcaChart') as HTMLCanvasElement;
const chartCtx = chartCanvas.getContext('2d');

// --- State & Types ---
let dcaChart: Chart | null = null;
type HistoricalPrice = { date: Date; price: number };

// --- Chart.js Global Config ---
Chart.defaults.color = '#e0e0e0';
Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.1)';
Chart.defaults.font.family = "'Inter', sans-serif";

// --- Formatters ---
const currencyFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const btcFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 8 });

// --- Functions ---

/**
 * Shows an error message in the UI.
 */
function showError(message: string) {
    errorMessageEl.textContent = message;
    errorMessageEl.style.display = 'block';
}

/**
 * Hides the error message.
 */
function hideError() {
    errorMessageEl.style.display = 'none';
}

/**
 * Shows or hides the loading spinner.
 */
function setUIDisabled(disabled: boolean) {
    calculateBtn.disabled = disabled;
    if (disabled) {
        loader.classList.add('visible');
    } else {
        loader.classList.remove('visible');
    }
}

/**
 * Parses a date string from the sheet into a Date object.
 * Assumes "D/M/YYYY" format.
 */
function parseSheetDate(dateString: string): Date | null {
    const parts = dateString.split('/');
    if (parts.length !== 3) return null;

    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1; // JS months are 0-indexed
    const year = parseInt(parts[2], 10);

    if (isNaN(day) || isNaN(month) || isNaN(year)) return null;

    const date = new Date(year, month, day);
    // Final check to ensure date is valid (e.g. not month 13)
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
        return null;
    }

    return date;
}

/**
 * Fetches historical and current Bitcoin prices from Google Sheets.
 */
async function fetchBitcoinPrices(): Promise<{ historicalPrices: HistoricalPrice[]; currentPrice: number }> {
    try {
        const [historicalResponse, currentPriceResponse] = await Promise.all([
            fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${HISTORICAL_RANGE}?key=${API_KEY}`),
            fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${CURRENT_PRICE_CELL}?key=${API_KEY}`)
        ]);

        if (!historicalResponse.ok || !currentPriceResponse.ok) {
            throw new Error('Network response was not ok. Check API key and Sheet permissions.');
        }

        const historicalData = await historicalResponse.json();
        const currentPriceData = await currentPriceResponse.json();

        if (!historicalData.values || !currentPriceData.values) {
            throw new Error('Invalid data received from API. The sheet might be empty or improperly formatted.');
        }

        const historicalPrices: HistoricalPrice[] = historicalData.values
            .map((row: any[]) => {
                const dateString = row[0];
                const price = parseFloat(row[1]);

                if (!dateString || isNaN(price)) return null;

                const date = parseSheetDate(dateString);
                if (!date) return null;

                return { date, price };
            })
            .filter((p: HistoricalPrice | null): p is HistoricalPrice => p !== null);
        
        if (historicalPrices.length === 0) {
            throw new Error('No valid historical price data could be parsed from the sheet.');
        }

        const currentPrice = parseFloat(currentPriceData.values[0][0]);

        if (isNaN(currentPrice)) {
             throw new Error('Could not parse the current price from the sheet.');
        }

        return { historicalPrices, currentPrice };
    } catch (error) {
        console.error("Google Sheets API Error:", error);
        throw new Error('Failed to fetch Bitcoin price data. Please check the sheet, API key, and data format.');
    }
}


/**
 * Calculates DCA results based on investment and price data.
 */
function calculateDCA(monthlyInvestment: number, data: { currentPrice: number, historicalPrices: HistoricalPrice[] }) {
    const { historicalPrices, currentPrice } = data;
    const chartLabels: string[] = [];
    const totalInvestedData: number[] = [];
    const portfolioValueData: number[] = [];
    let totalInvested = 0;
    let totalBtc = 0;

    for (const record of historicalPrices) {
        const btcPrice = record.price;
        const btcBought = monthlyInvestment / btcPrice;

        totalBtc += btcBought;
        totalInvested += monthlyInvestment;

        chartLabels.push(record.date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));
        totalInvestedData.push(totalInvested);
        portfolioValueData.push(totalBtc * btcPrice);
    }
    
    const finalPortfolioValue = totalBtc * currentPrice;

    return {
        chartLabels,
        totalInvestedData,
        portfolioValueData,
        summary: {
            totalInvested,
            finalPortfolioValue,
            totalBtc
        }
    };
}


/**
 * Updates the summary cards with the calculated data.
 */
function updateSummary(summary: { totalInvested: number, finalPortfolioValue: number, totalBtc: number }) {
    totalInvestedEl.textContent = currencyFormatter.format(summary.totalInvested);
    currentValueEl.textContent = currencyFormatter.format(summary.finalPortfolioValue);
    totalBtcEl.textContent = `${btcFormatter.format(summary.totalBtc)} BTC`;
}

/**
 * Renders or updates the Chart.js chart.
 */
function updateChart(labels: string[], investedData: number[], valueData: number[]) {
    if (dcaChart) {
        dcaChart.destroy();
    }

    if (!chartCtx) return;

    dcaChart = new Chart(chartCtx, {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Total Invested (USD)',
                    data: investedData,
                    borderColor: '#3b82f6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.4,
                    pointRadius: 0
                },
                {
                    label: 'Portfolio Value (USD)',
                    data: valueData,
                    borderColor: '#f7931a',
                    backgroundColor: 'rgba(247, 147, 26, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.4,
                    pointRadius: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        font: { size: 14 }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: (context) => `${context.dataset.label}: ${currencyFormatter.format(context.parsed.y)}`
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    ticks: {
                        callback: (value) => currencyFormatter.format(Number(value))
                    }
                },
                x: {
                    grid: {
                        display: false
                    }
                }
            }
        }
    });
}

/**
 * Main handler to orchestrate the calculation and rendering process.
 */
async function handleCalculate(event?: Event) {
    if (event) event.preventDefault();
    hideError();

    const monthlyInvestment = parseFloat(monthlyInvestmentEl.value);
    const numMonths = parseInt(monthsEl.value, 10);
    
    if (isNaN(monthlyInvestment) || isNaN(numMonths) || monthlyInvestment <= 0 || numMonths <= 0) {
        showError("Please enter valid positive numbers for all fields.");
        return;
    }

    setUIDisabled(true);

    try {
        const allPriceData = await fetchBitcoinPrices();
        
        if (allPriceData.historicalPrices.length < numMonths) {
            throw new Error(`Not enough historical data available. Sheet contains data for ${allPriceData.historicalPrices.length} months, but ${numMonths} were requested.`);
        }

        const relevantHistoricalPrices = allPriceData.historicalPrices.slice(-numMonths);
        
        const priceDataForCalc = {
            currentPrice: allPriceData.currentPrice,
            historicalPrices: relevantHistoricalPrices
        };

        const calculationResults = calculateDCA(monthlyInvestment, priceDataForCalc);
        
        updateSummary(calculationResults.summary);
        updateChart(calculationResults.chartLabels, calculationResults.totalInvestedData, calculationResults.portfolioValueData);
    } catch (error) {
        const err = error as Error;
        showError(err.message);
        // Clear old results on error
        updateSummary({ totalInvested: 0, finalPortfolioValue: 0, totalBtc: 0 });
        if(dcaChart) {
            dcaChart.destroy();
            dcaChart = null;
        }
    } finally {
        setUIDisabled(false);
    }
}

// --- Event Listeners ---
form.addEventListener('submit', handleCalculate);
window.addEventListener('load', () => handleCalculate());
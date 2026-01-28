/**
 * A mocked Chart.js tool.
 * In a real system this would take arbitrary data and build a Chart.js config.
 * Here we return a fixed configuration and echo back the input description.
 */
export function generateChartConfig({ description, labels, values } = {}) {
  const safeLabels = labels || ["Jan", "Feb", "Mar", "Apr"];
  const safeValues = values || [10, 20, 15, 30];

  return {
    type: "bar",
    data: {
      labels: safeLabels,
      datasets: [
        {
          label: description || "Sample Dataset",
          data: safeValues,
          backgroundColor: "rgba(75, 192, 192, 0.2)",
          borderColor: "rgba(75, 192, 192, 1)",
          borderWidth: 1,
        },
      ],
    },
    options: {
      responsive: true,
      scales: {
        y: {
          beginAtZero: true,
        },
      },
    },
  };
}



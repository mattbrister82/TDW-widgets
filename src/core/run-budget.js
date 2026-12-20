// Seconds left in this run's budget. The widget sets RUN_BUDGET_S and T_START before this.
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;

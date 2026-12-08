# Data Science

A fresher in data science in India (Data Analyst, Junior Data Scientist or Analytics Trainee) pulls data with SQL, cleans and explores it with Python, finds patterns, tests ideas with statistics, builds simple predictive models, and explains the results to people who are not technical. This roadmap goes from Python and pandas through SQL, charts and dashboards, statistics and A/B testing, to machine learning, clustering and forecasting. It ends with one deployed end-to-end project, a resume and mock interviews.

**By the end of week 12 you and your students can:**
- Pull and combine data with SQL, including joins, GROUP BY, subqueries, CTEs and window functions.
- Clean, explore and chart a messy real dataset with pandas, Matplotlib and Seaborn, and build a simple dashboard in Power BI or Looker Studio.
- Use statistics correctly: describe data, build confidence intervals, and run and explain a hypothesis test and an A/B test.
- Build, tune and evaluate regression, classification and clustering models with scikit-learn, and pick the right metric for the business question.
- Show one deployed end-to-end project, from raw data to a Streamlit app, with a clear README, on a one-page resume.
- Answer common fresher data science technical, case-study and HR questions clearly.

## Before week 1
- Any laptop with 8 GB RAM is enough. Heavy work can run in the free notebooks of Google Colab or Kaggle.
- Install [Python](https://www.python.org/downloads/) 3.12 or newer and [Visual Studio Code](https://code.visualstudio.com/) with its Python and Jupyter extensions.
- Open [Google Colab](https://colab.research.google.com/) with your Google account and go through the "Welcome to Colab" notebook.
- Make free accounts on [Kaggle](https://www.kaggle.com/), [GitHub](https://github.com/signup) and [LeetCode](https://leetcode.com/) (for SQL practice), and create one public GitHub repository, `data-science-roadmap`, for all weekly tasks.
- For week 5: Power BI Desktop is free on Windows. On a Mac or Linux, use Looker Studio instead, which is free and runs in the browser.

## Week 1: Python for data and your workspace

**Goal:** Write clean Python in notebooks and use NumPy for fast calculations on data.

**Topics**
- Jupyter and Colab notebooks: code and Markdown cells, running cells in order, restarting the runtime, saving to GitHub
- Types, strings and f-strings; lists, tuples, dictionaries and sets
- Conditions, loops, functions and list comprehensions
- Reading files with `open()` and the `csv` module
- Classes in brief: `__init__`, attributes and methods
- NumPy arrays: `shape`, `dtype`, indexing, slicing and boolean masks
- Vectorisation, broadcasting, and aggregates such as `mean`, `std` and `argmax`

**Learn first (free)**
- [Python](https://www.kaggle.com/learn/python) (Kaggle Learn): do all 7 lessons with their exercises, from "Hello, Python" to "Working with External Libraries" (about 5 hours).
- [Python Tutorial For Beginners in Hindi - Complete Python Course](https://www.youtube.com/watch?v=UrsmFxEIp5k) (Hindi, YouTube, CodeWithHarry): Hindi option instead of the Kaggle lessons. Watch from the start to 5:34:55 (chapters 0 to 8); skip the practice sets if you are short of time (about 5 hours).
- [NumPy: the absolute basics for beginners](https://numpy.org/doc/stable/user/absolute_beginners.html) (Docs, NumPy): read from the section that explains what an array is down to "Transposing and reshaping a matrix", and run every example in Colab (about 1.5 hours).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Notebooks and Python basics: store 10 days of sales in Colab and find the total, the average and the best day live | Leader |
| Tue | Lists, dictionaries and loops: keep orders as a list of dicts and compute revenue per product live | Sub-leader 1 |
| Wed | Functions and comprehensions: turn the revenue code into reusable functions, then rewrite two loops as comprehensions | Sub-leader 2 |
| Thu | NumPy: time a Python loop against `np.sum` on a million numbers, then use a boolean mask to find days above average | Sub-leader 1 |
| Fri | Review and interview drill: list vs tuple vs set vs dict, why NumPy is fast, broadcasting, comprehensions | Leader |

**Hands-on task**
Build a "monthly sales summary" notebook: read a CSV of at least 100 sales rows with the `csv` module (generate the data with Python if you have none), compute totals, averages and the top 5 products in plain Python, then redo the numbers with NumPy and compare the time taken. Push it to `data-science-roadmap`. Done when:
- The notebook runs from top to bottom after restarting the runtime.
- It has at least 3 functions, 1 list comprehension and 1 dictionary used for grouping.
- The plain Python and NumPy results match, and the time taken by both is printed.

**Interview questions**
1. **What is the difference between a list, a tuple, a set and a dictionary?** A list is ordered and mutable, and a tuple is ordered but cannot be changed. A set holds unique items with fast membership checks, and a dictionary maps unique keys to values with fast lookup by key.
2. **Why is NumPy faster than Python lists for numbers?** NumPy keeps numbers of one type in one continuous block of memory and runs whole-array operations in compiled C code, which is called vectorisation. A Python loop handles one object at a time.
3. **What is broadcasting in NumPy?** It lets NumPy combine arrays of different shapes by stretching dimensions of size 1 without copying data. For example, subtracting the column means (shape (3,)) from a (100, 3) matrix centres every row.
4. **What is the difference between `==` and `is`?** `==` checks whether two values are equal, while `is` checks whether two names point to the same object. Use `is` only to compare with `None`.
5. **What is a list comprehension? Can you give an example?** It builds a list from an iterable and an optional condition in one line. For example, `[p * 1.18 for p in prices if p > 100]` adds 18% GST to every price above 100.
6. **Why is a mutable default argument a bug?** Default values are created once, when the function is defined, so `def add(x, items=[])` shares the same list across calls. Use `items=None` and create a new list inside the function.
7. **How do you handle a file that might not exist?** Put the open in a `try` block and catch `FileNotFoundError` to show a clear message. Use `with open(...)` so the file is always closed, even if an error happens.
8. **How would you find the top 3 values in a NumPy array?** `np.sort(a)[-3:]` gives the values and `np.argsort(a)[-3:]` gives their positions. For very large arrays, `np.argpartition` finds them without sorting everything.

## Week 2: Data wrangling with pandas

**Goal:** Load, clean, reshape and combine messy real data with pandas.

**Topics**
- `Series` and `DataFrame`; `read_csv` and `read_excel`; `head`, `info`, `describe` and `dtypes`
- Selecting with `loc`, `iloc` and boolean filters; sorting; adding and renaming columns
- Missing values with `isna`, `dropna` and `fillna`; duplicates; fixing data types
- Dates with `to_datetime` and the `.dt` accessor; month and weekday columns
- Text cleaning with the `.str` accessor; fixing inconsistent categories
- `groupby` with `agg`, `value_counts`, `pivot_table` and `melt`
- Combining tables with `merge` (inner, left, outer) and `concat`

**Learn first (free)**
- [Pandas](https://www.kaggle.com/learn/pandas) (Kaggle Learn): do all 6 lessons with their exercises, from "Creating, Reading and Writing" to "Renaming and Combining" (about 4 hours).
- [Data Cleaning](https://www.kaggle.com/learn/data-cleaning) (Kaggle Learn): lessons 1, 3 and 5 (handling missing values, parsing dates, inconsistent data entry) (about 2.5 hours).
- [10 minutes to pandas](https://pandas.pydata.org/docs/user_guide/10min.html) (Docs, pandas): run every example once and keep the page as a quick reference (about 45 minutes).
- [Python Pandas Tutorial in Hindi](https://www.youtube.com/watch?v=RhEjmHeDNoA) (Hindi, YouTube, CodeWithHarry): Hindi option for the pandas basics; watch the whole video on Series, DataFrames and reading and writing CSV and Excel files (about 1 hour 5 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | pandas basics: load a public Kaggle CSV (for example IPL matches or used cars) and explore it with `head`, `info`, `describe` and `loc` live | Leader |
| Tue | Cleaning: count and fix missing values, duplicates and wrong types in the same dataset live | Sub-leader 1 |
| Wed | Dates and text: parse a date column, add month and weekday, and clean messy city names with `.str` live | Sub-leader 2 |
| Thu | groupby, pivot_table and merge: revenue by month and city, then merge in a small lookup table live | Sub-leader 2 |
| Fri | Review and interview drill: `loc` vs `iloc`, missing values, `merge` vs `concat`, `groupby`, `apply` vs column operations | Leader |

**Hands-on task**
Pick a messy public dataset from Kaggle (at least 5,000 rows, with date and text columns) and write a cleaning notebook that produces a tidy CSV ready for analysis. Done when:
- Missing values, duplicates and wrong types are counted before and after cleaning, and each fix is explained in one line.
- Dates are real datetime columns and categories are consistent (for example no "Delhi" next to "delhi ").
- At least 3 business questions are answered with `groupby` or `pivot_table`, with the answers written in Markdown.
- The notebook and the cleaned CSV (or a link to it) are on GitHub.

**Interview questions**
1. **What is the difference between `loc` and `iloc`?** `loc` selects rows and columns by label and includes the end of a slice. `iloc` selects by integer position and excludes the end.
2. **How do you handle missing values?** First find how many values are missing and why. Drop rows only when very few are affected; otherwise fill numbers with the median, categories with the mode or "Unknown", and add a flag column if the gap itself may matter.
3. **What is the difference between `merge` and `concat`?** `merge` joins two DataFrames on key columns, like a SQL join. `concat` simply stacks DataFrames by rows or columns without matching keys.
4. **What does `groupby` do?** It splits the rows into groups by one or more columns, applies a function such as `sum` or `mean` to each group, and combines the results. For example, `df.groupby("city")["amount"].mean()` gives the average order value per city.
5. **What is the difference between an inner and a left merge?** An inner merge keeps only the keys found in both tables. A left merge keeps every row of the left table and fills NaN where the right table has no match.
6. **Why is `apply` with a Python function usually slower than column operations?** `apply` calls your Python function once for every row, while pandas and NumPy column operations run on the whole column in compiled code. Use `apply` only when no column operation can do the job.
7. **How would you find and remove duplicate rows?** Count them with `df.duplicated().sum()` and remove them with `df.drop_duplicates()`. Choose the `subset` of columns that defines a duplicate and whether to keep the first or the last copy.
8. **How do you turn a column of date strings into months?** Parse it with `pd.to_datetime(df["date"], errors="coerce")`, which turns bad values into NaT, then use `df["date"].dt.month` or `df["date"].dt.to_period("M")`.

## Week 3: SQL for data analysis

**Goal:** Answer business questions with SQL using filters, aggregates and joins.

**Topics**
- Tables, rows and columns; primary and foreign keys; SQLite on your laptop or in the browser
- `SELECT`, `WHERE`, `ORDER BY`, `LIMIT`, `DISTINCT`, `LIKE`, `IN`, `BETWEEN` and `NULL` handling
- Aggregates `COUNT`, `SUM`, `AVG`, `MIN` and `MAX`; `GROUP BY` and `HAVING`
- `INNER JOIN`, `LEFT JOIN` and self joins; why the row count changes after a join
- The order in which SQL runs a query: FROM, WHERE, GROUP BY, HAVING, SELECT, ORDER BY, LIMIT
- `CASE WHEN` for buckets and conditional counts
- Running SQL from Python with `sqlite3` and `pd.read_sql`

**Learn first (free)**
- [SQLBolt - Learn SQL - Introduction to SQL](https://sqlbolt.com/) (Interactive, SQLBolt): do lessons 1 to 12 with every exercise (SELECT, filtering, sorting, joins, NULLs, expressions, aggregates, GROUP BY, HAVING and the order of execution) (about 2 hours).
- [CS50's Introduction to Databases with SQL](https://cs50.harvard.edu/sql/) (Harvard CS50): watch the Week 0 (Querying) and Week 1 (Relating) lectures, which cover SELECT, filtering, aggregates, keys, subqueries, joins, sets and GROUP BY (about 3 hours in total).
- [SQL - Complete Course in 3 Hours](https://www.youtube.com/watch?v=hlGoQC332VM) (Hindi, YouTube, Apna College): Hindi option; watch 46:11 to 2:53:54, from SELECT through keys, GROUP BY, HAVING and JOINs (about 2 hours).
- [SQL 50](https://leetcode.com/studyplan/top-sql-50/) (Practice, LeetCode): solve the first 15 problems of this free study plan (about 3 hours across the week).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | SELECT, WHERE and ORDER BY: query an orders table in SQLite to find last month's 10 biggest orders live | Leader |
| Tue | Aggregates and GROUP BY: revenue and order count per city, then only cities with more than 100 orders using HAVING | Sub-leader 1 |
| Wed | Joins: join orders to customers and products, and use a LEFT JOIN to find customers with no orders live | Sub-leader 2 |
| Thu | CASE WHEN and SQL in Python: put customers into spend bands, then load the result into pandas with `pd.read_sql` | Sub-leader 1 |
| Fri | Review and interview drill: WHERE vs HAVING, join types, NULLs, the order of execution, one query written on the board | Leader |

**Hands-on task**
Load a public e-commerce or retail dataset from Kaggle into SQLite and write 12 SQL queries in `queries.sql` that answer real business questions. Also solve 15 problems from LeetCode's SQL 50. Done when:
- Every query has a one-line comment that states the business question it answers.
- At least 3 queries use joins, 3 use GROUP BY with HAVING and 2 use CASE WHEN.
- The results of 3 queries are loaded into pandas and charted in a notebook, and 15 SQL 50 problems are accepted.

**Interview questions**
1. **What is the difference between WHERE and HAVING?** WHERE filters rows before grouping and cannot use aggregate functions. HAVING filters groups after GROUP BY and can, for example `HAVING COUNT(*) > 100`.
2. **What are the types of joins?** INNER JOIN keeps only matching rows, and LEFT JOIN keeps every left row with NULLs where the right side has no match; RIGHT and FULL OUTER JOIN follow the same idea. A self join joins a table to itself, such as employees to their managers.
3. **In what order does SQL run a query?** FROM and JOIN first, then WHERE, GROUP BY, HAVING, SELECT, DISTINCT, ORDER BY and finally LIMIT. That is why a column alias made in SELECT cannot be used in WHERE.
4. **What is the difference between `COUNT(*)`, `COUNT(column)` and `COUNT(DISTINCT column)`?** `COUNT(*)` counts all rows, and `COUNT(column)` skips NULLs in that column. `COUNT(DISTINCT column)` counts the unique non-NULL values.
5. **Why can a join increase the number of rows?** If a key appears many times in the other table (one-to-many), each row is repeated once per match. Check row counts before and after a join so you do not double-count revenue.
6. **How do NULLs behave in comparisons?** Any comparison with NULL gives unknown, so `WHERE x = NULL` returns nothing. Use `IS NULL` or `IS NOT NULL`, and `COALESCE` to replace NULLs with a default.
7. **How do you find customers who have never placed an order?** LEFT JOIN customers to orders on the customer ID and keep the rows where the order ID IS NULL. `WHERE NOT EXISTS` with a subquery on orders works too.
8. **How would you find the top 5 products by revenue?** Join order items to products, GROUP BY the product, compute `SUM(quantity * price)` as revenue, then ORDER BY revenue descending and LIMIT 5.

## Week 4: Advanced SQL

**Goal:** Write the analytical SQL that data interviews test: subqueries, CTEs and window functions.

**Topics**
- Subqueries in WHERE, FROM and SELECT; correlated subqueries; `EXISTS`
- Common table expressions (`WITH`) to split a long query into clear steps
- Window functions: `OVER`, `PARTITION BY` and `ORDER BY` inside the window
- `ROW_NUMBER`, `RANK` and `DENSE_RANK`; top N per group
- `LAG` and `LEAD` for month-on-month change; running totals with `SUM() OVER`
- Grouping by month; cohorts and retention
- `UNION` vs `UNION ALL`; writing readable SQL and checking the results

**Learn first (free)**
- [SQL Window Functions](https://mode.com/sql-tutorial/sql-window-functions/) (Tutorial, Mode SQL tutorial): the whole lesson on window syntax, running totals, ROW_NUMBER, RANK, DENSE_RANK, NTILE, LAG and LEAD (about 1 hour).
- [3.5. Window Functions](https://www.postgresql.org/docs/current/tutorial-window.html) (Docs, PostgreSQL): the whole section, then try each example on a small table of your own (about 20 minutes).
- [SQL 50](https://leetcode.com/studyplan/top-sql-50/) (Practice, LeetCode): solve the next 20 problems of the study plan (about 4 hours across the week).
- [SQL - Complete Course in 3 Hours](https://www.youtube.com/watch?v=hlGoQC332VM) (Hindi, YouTube, Apna College): Hindi option for subqueries; watch 2:53:54 to 3:11:26 (about 20 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Subqueries and CTEs: rewrite one long nested query as a CTE, step by step, live | Leader |
| Tue | ROW_NUMBER, RANK and DENSE_RANK: top 3 products in every category, and how ties change each function | Sub-leader 1 |
| Wed | LAG, LEAD and running totals: month-on-month revenue growth and a running total of sales live | Sub-leader 2 |
| Thu | Cohorts and retention: count how many customers from each first-order month ordered again in later months | Sub-leader 2 |
| Fri | Review and interview drill: second highest salary three ways, RANK vs DENSE_RANK, CTE vs subquery, UNION vs UNION ALL | Leader |

**Hands-on task**
Add 8 advanced queries to last week's `queries.sql` on the same dataset: top 3 products per category, month-on-month revenue growth with LAG, a running total, the repeat-customer rate and a monthly retention table. Reach 35 solved SQL 50 problems in total. Done when:
- Every advanced query uses a CTE or a window function and has a comment that explains its logic.
- The retention table is loaded into pandas and drawn as a heatmap in a notebook.
- 35 SQL 50 problems are accepted, and the README lists your 5 hardest with one line on each.

**Interview questions**
1. **What is a window function, and how is it different from GROUP BY?** A window function computes a value over a set of related rows but keeps every row, while GROUP BY collapses each group into one row. For example, `AVG(salary) OVER (PARTITION BY dept)` shows each employee next to their department's average.
2. **What is the difference between ROW_NUMBER, RANK and DENSE_RANK?** With tied values, ROW_NUMBER still numbers every row uniquely (1, 2, 3). RANK gives ties the same rank and skips the next one (1, 1, 3), and DENSE_RANK gives ties the same rank with no gap (1, 1, 2).
3. **How do you find the second highest salary?** `SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees);` works. Ranking with `DENSE_RANK() OVER (ORDER BY salary DESC)` and keeping rank 2 also handles ties and extends to the nth highest.
4. **What is a CTE, and why would you use one?** A common table expression, written `WITH name AS (...)`, is a named temporary result used by the query that follows. It makes long logic readable step by step, and it can be recursive.
5. **How do you get the top 3 products in each category?** In a CTE, number the products with `ROW_NUMBER() OVER (PARTITION BY category ORDER BY revenue DESC)`, then keep the rows where that number is 3 or less.
6. **How do you calculate month-on-month growth?** Total the revenue per month, then use `LAG(revenue) OVER (ORDER BY month)` to bring last month's value onto the same row and compute (revenue minus last month) divided by last month.
7. **What is the difference between UNION and UNION ALL?** UNION removes duplicate rows, which costs extra work, while UNION ALL keeps every row and is faster. Use UNION ALL unless you need the duplicates removed.
8. **How would you calculate a customer retention rate?** Find each customer's first order month (their cohort), count how many from each cohort ordered again in each later month, and divide by the cohort size. Window functions or a self join on the orders table do this.

## Week 5: Charts, EDA and dashboards

**Goal:** Explore data with charts, tell a clear story from it, and build a simple interactive dashboard.

**Topics**
- Exploratory data analysis (EDA): univariate, bivariate and multivariate views; outliers with box plots and the IQR rule
- Matplotlib basics: figure, axes, titles, labels and saving charts
- Seaborn: histogram, box plot, bar chart, scatter plot, line chart and correlation heatmap
- Choosing the right chart for the question, and charts that mislead (cut axes, 3D pies)
- Storytelling: one message per chart, titles that state the finding, a short summary for a manager
- Excel for analysts: pivot tables, `XLOOKUP` or `VLOOKUP`, and conditional formatting
- Dashboards in Power BI Desktop or Looker Studio: loading data, visuals, filters and a simple measure

**Learn first (free)**
- [Data Visualization](https://www.kaggle.com/learn/data-visualization) (Kaggle Learn): lessons 1 to 5, from "Hello, Seaborn" to "Distributions" (about 2 hours).
- [User guide and tutorial](https://seaborn.pydata.org/tutorial.html) (Docs, seaborn): read "An introduction to seaborn" and "Overview of seaborn plotting functions" (about 45 minutes).
- [Get started with Microsoft data analytics](https://learn.microsoft.com/en-us/training/paths/get-started-power-bi/) (Microsoft Learn): the 4 free modules on the data analyst's work and building reports in Power BI (about 2 to 3 hours).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi option for EDA; videos 19 to 21 (Understanding Your Data, EDA using Univariate Analysis, EDA using Bivariate and Multivariate Analysis) (about 1.5 hours).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | The EDA process: walk through last week's cleaned dataset (shape, distributions, outliers, relationships) live | Leader |
| Tue | Matplotlib and Seaborn: show one insight as a bar chart, a box plot and a heatmap, and pick the clearest | Sub-leader 1 |
| Wed | Storytelling: rewrite five chart titles so each states its finding, and fix a misleading chart live | Sub-leader 2 |
| Thu | Dashboards: build a one-page sales dashboard in Power BI or Looker Studio with three visuals and two filters | Sub-leader 1 |
| Fri | Review and interview drill: histogram vs bar chart, choosing a chart, outliers, correlation vs causation, a 2-minute insight summary | Leader |

**Hands-on task**
Write an EDA report notebook on your dataset with at least 8 charts, each with a title that states its finding, and build a one-page dashboard in Power BI or Looker Studio from the same data. Done when:
- The notebook covers distributions, outliers, relationships and trends over time, and ends with 5 insights in plain English.
- Every chart has a clear title, labelled axes and units.
- The dashboard has at least 3 visuals and 2 filters, and the README has a screenshot, a short explanation and, for Looker Studio, a public link.

**Interview questions**
1. **What do you look for in exploratory data analysis?** The shape and types of the data, missing values, distributions, outliers, relationships between variables, trends over time and data errors. EDA guides cleaning and modelling, and often answers the business question on its own.
2. **How do you detect outliers?** Use box plots and the IQR rule (below Q1 minus 1.5 times the IQR, or above Q3 plus 1.5 times the IQR), z-scores above about 3, or business rules. Then decide whether each one is an error to fix or a real extreme value to keep.
3. **When would you use a histogram, a bar chart, a box plot and a scatter plot?** A histogram shows how one numeric variable is distributed, and a bar chart compares a value across categories. A box plot compares distributions and shows outliers, and a scatter plot shows the relationship between two numeric variables.
4. **Ice-cream sales and drowning cases have a correlation of 0.85. What do you conclude?** Only that they move together. Both rise in summer, so hot weather is a likely common cause (a confounder), and correlation alone never proves that one causes the other.
5. **What is the difference between covariance and correlation?** Covariance shows the direction of a relationship but depends on the units. Correlation scales it to between -1 and 1, so you can compare the strength across different pairs of variables.
6. **What is a pivot table, and when would you use one?** A pivot table summarises data by grouping rows and columns and aggregating a value, such as revenue by region and month. It is the Excel and Power BI version of pandas `pivot_table`.
7. **What makes a dashboard useful?** It answers a few specific questions for one audience, shows the key numbers first, uses filters instead of extra pages, keeps charts simple and consistent, and refreshes from a reliable data source.
8. **How would you present a finding to a manager who is not technical?** Lead with the answer and its business impact in one sentence, show one clear chart that proves it, then say what you recommend and how confident you are.

## Week 6: Probability and statistics

**Goal:** Describe data with the right statistics and reason about uncertainty with probability, sampling and confidence intervals.

**Topics**
- Mean, median, mode, variance, standard deviation, percentiles and the IQR
- Probability rules, independent events, conditional probability and Bayes' theorem
- Distributions: normal, binomial, Poisson and uniform; skewness
- Populations, samples and sampling bias
- The central limit theorem and the standard error
- Confidence intervals and what a 95% interval really means
- Z-scores and standardising data

**Learn first (free)**
- [Statistics Fundamentals](https://www.youtube.com/playlist?list=PLblh5JKOoLUK0FLuzwntyYI10UQFUhsY9) (YouTube, StatQuest): videos 1, 2, 3, 7, 20 and 21 (histograms, probability distributions, the normal distribution, mean, variance and standard deviation, conditional probabilities, Bayes' theorem) (about 55 minutes).
- [The Central Limit Theorem, Clearly Explained!!!](https://www.youtube.com/watch?v=YAlJCEDH2uY) (YouTube, StatQuest): the whole video.
- [Confidence Intervals, Clearly Explained!!!](https://www.youtube.com/watch?v=TqOeMYtOc1w) (YouTube, StatQuest): the whole video.
- [Seeing Theory](https://seeing-theory.brown.edu/) (Interactive book, Seeing Theory): the chapters Basic Probability, Compound Probability and Probability Distributions, trying every interactive picture (about 1 hour).
- [Maths for Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_RmvbYFaaeLY28cWeqV-3vADST) (Hindi, YouTube, CampusX): Hindi option for probability; video 14 (joint, marginal and conditional probability, and Bayes' theorem).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Descriptive statistics: compute the mean, median, standard deviation and IQR of delivery times by hand and in pandas, and show how one outlier moves the mean | Leader |
| Tue | Probability and Bayes: work out on the board how likely a fraud-flagged transaction is to be fraud, then check it with a simulation in Python | Sub-leader 1 |
| Wed | Distributions: simulate normal, binomial and Poisson data in NumPy and match each one to a real business example | Sub-leader 2 |
| Thu | Sampling and the central limit theorem: draw 1,000 samples from skewed data, plot their means, and build a 95% confidence interval | Sub-leader 2 |
| Fri | Review and interview drill: mean vs median, standard deviation, Bayes' theorem, the central limit theorem, what a confidence interval means | Leader |

**Hands-on task**
Make a "statistics in practice" notebook on a real dataset: describe 3 numeric columns with the right summary statistics, show the central limit theorem by simulation, build a 95% confidence interval for one average both by formula and by bootstrapping, and solve one Bayes' theorem problem by formula and by simulation. Done when:
- Each summary statistic has one line on why it suits that column (for example the median for skewed incomes).
- The simulation plot shows the sample means looking normal even though the data is skewed.
- The formula and bootstrap intervals are close, and the notebook explains in plain words what the interval means.

**Interview questions**
1. **When is the median better than the mean?** For skewed data or data with outliers, such as salaries or house prices. A few very large values pull the mean up but barely move the median.
2. **What is the difference between variance and standard deviation?** Variance is the average squared distance from the mean. Standard deviation is its square root, so it is in the same units as the data and easier to read.
3. **What does Bayes' theorem say?** It updates a probability with new evidence: P(A given B) = P(B given A) times P(A) divided by P(B). For example, a positive test for a rare disease can still mean a low chance of having it, because the disease is rare.
4. **What is the central limit theorem, and why does it matter?** The means of large enough random samples follow a roughly normal distribution, whatever the shape of the original data. That is why we can build confidence intervals and run tests on averages.
5. **What does a 95% confidence interval mean?** If we repeated the sampling many times, about 95% of the intervals built this way would contain the true value. It does not mean there is a 95% chance that the true value is in this one interval.
6. **What is the difference between a population and a sample, and what is sampling bias?** The population is everyone we care about, and the sample is the part we measure. Sampling bias happens when the sample is not representative, such as surveying only app users about all customers.
7. **When would you use a binomial and when a Poisson distribution?** A binomial counts successes in a fixed number of yes-or-no trials, such as purchases out of 1,000 visitors. A Poisson counts events in a fixed time or space, such as orders per hour.
8. **What is a z-score?** It is how many standard deviations a value is from the mean: (x minus the mean) divided by the standard deviation. It puts different scales on one scale and flags values beyond about 3 as possible outliers.

## Week 7: Hypothesis testing and A/B testing

**Goal:** Make decisions with data by running, reading and explaining hypothesis tests and A/B tests correctly.

**Topics**
- Null and alternative hypotheses; one-tailed and two-tailed tests
- p-values, the significance level, type I and type II errors, and statistical power
- t-tests (one-sample, two-sample and paired), the chi-square test and the idea of ANOVA
- Choosing a test from the data type and the question
- A/B testing: the metric, randomisation, sample size, test length and reading the result
- Common mistakes: peeking at results early, testing many metrics, novelty effects
- Practical vs statistical significance; correlation vs causation

**Learn first (free)**
- [Hypothesis Testing and The Null Hypothesis, Clearly Explained!!!](https://www.youtube.com/watch?v=0oc49DyA3hU) (YouTube, StatQuest): the whole video.
- [p-values: What they are and how to interpret them](https://www.youtube.com/watch?v=vemZtEM63GY) (YouTube, StatQuest): the whole video.
- [OpenIntro Statistics](https://www.openintro.org/book/os/) (Free book, OpenIntro): download the free PDF and read the chapters "Foundations for inference" and "Inference for numerical data" (about 3 hours).
- [How Not To Run an A/B Test](https://www.evanmiller.org/how-not-to-run-an-ab-test.html) (Article, Evan Miller): the whole article on why checking results early produces false wins (about 15 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Hypothesis tests: state the null and alternative for "the new checkout page raises conversion", then run a two-sample t-test with SciPy live | Leader |
| Tue | p-values and errors: simulate 1,000 A/A tests to show that about 5% look "significant" by pure chance | Sub-leader 1 |
| Wed | Choosing a test: t-test vs chi-square vs ANOVA on three real questions, then a chi-square test on a contingency table live | Sub-leader 2 |
| Thu | A/B test design: choose the metric, work out the sample size for a 2-point lift, and show how peeking inflates false wins | Sub-leader 1 |
| Fri | Review and interview drill: what a p-value means, type I vs type II errors, power, picking a test, designing an A/B test | Leader |

**Hands-on task**
Analyse an A/B test dataset from Kaggle (for example a landing-page test): check that the two groups are balanced, compute both conversion rates, run the right test, and write a one-page recommendation for a product manager. Done when:
- The hypotheses, the significance level and the choice of test are written down before any result.
- The notebook reports the difference with a 95% confidence interval and the p-value, and explains each in plain words.
- The recommendation says ship, do not ship or test longer, with the reason and the expected business impact.

**Interview questions**
1. **What is a p-value?** It is the probability of seeing a result at least this extreme if the null hypothesis were true. A small p-value means the data would be surprising under the null; it is not the probability that the null is true.
2. **What are type I and type II errors?** A type I error is a false positive: rejecting a true null, such as shipping a feature that does not help. A type II error is a false negative: missing a real effect; the significance level controls type I errors, and power controls type II errors.
3. **What is statistical power, and how do you increase it?** Power is the chance of detecting a real effect of a given size. A larger sample, a bigger effect, a less noisy metric or a higher significance level all increase it.
4. **When would you use a t-test and when a chi-square test?** A t-test compares the means of a numeric variable between two groups, such as average order value. A chi-square test checks whether two categorical variables are related, such as device type and conversion.
5. **How would you design an A/B test for a new checkout button?** Pick one primary metric (checkout conversion) plus guardrail metrics, randomly split users into control and treatment, and work out the sample size for the smallest lift worth detecting. Run it for full weeks and test once, at the planned end.
6. **Why is it a problem to keep checking an A/B test and stop when it looks significant?** Every look is another chance for a false positive, so stopping the first time the p-value dips below 0.05 creates many false wins. Fix the sample size in advance, or use a sequential testing method.
7. **What is the difference between statistical and practical significance?** With a huge sample, even a tiny, worthless difference can be statistically significant. Always report the size of the effect and its business value along with the p-value.
8. **Sales went up 10% after a new feature launched. Did the feature cause it?** Not necessarily: seasonality, a marketing campaign or another change could explain it. A randomised A/B test, or at least a comparison with a similar control group, is needed before claiming cause.

## Week 8: Machine learning I: regression and classification

**Goal:** Follow the full supervised learning workflow and evaluate regression and classification models with the right metrics.

**Topics**
- What machine learning is; supervised vs unsupervised; regression vs classification
- Train, validation and test splits; data leakage
- Linear regression, the cost function and gradient descent; MAE, RMSE and R2
- Logistic regression, the sigmoid function and the decision threshold
- The confusion matrix, accuracy, precision, recall, F1 and ROC-AUC
- k-nearest neighbours and why feature scaling matters
- The scikit-learn workflow: `train_test_split`, `fit`, `predict` and `score`

**Learn first (free)**
- [Linear regression](https://developers.google.com/machine-learning/crash-course/linear-regression) (Google Machine Learning Crash Course): the whole module, including loss and gradient descent, with its exercises (about 80 minutes).
- [Classification](https://developers.google.com/machine-learning/crash-course/classification) (Google Machine Learning Crash Course): the whole module on thresholds, the confusion matrix, accuracy, precision, recall, ROC and AUC (about 70 minutes).
- [Intro to Machine Learning](https://www.kaggle.com/learn/intro-to-machine-learning) (Kaggle Learn): lessons 1 to 5, from "How Models Work" to "Underfitting and Overfitting", with exercises (about 2 hours).
- [Machine Learning](https://www.youtube.com/playlist?list=PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF) (YouTube, StatQuest): videos 10 (Linear Regression, Clearly Explained!!!), 16 (Logistic Regression), 3 (The Confusion Matrix) and 23 (ROC and AUC) (about 1 hour).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi option; videos 50 (simple linear regression), 52 (regression metrics), 72 (sigmoid function), 76 (accuracy and confusion matrix) and 77 (precision, recall and F1 score).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | The ML workflow: frame a house-price problem, split train and test sets with a fixed `random_state`, and explain leakage live | Leader |
| Tue | Linear regression: fit it with scikit-learn, read the coefficients, and explain MAE, RMSE and R2 in the units of the price | Sub-leader 1 |
| Wed | Logistic regression: predict loan default and show how moving the threshold trades precision against recall | Sub-leader 2 |
| Thu | Metrics: build the confusion matrix and ROC curve for the loan model, and choose a metric from the business cost | Sub-leader 2 |
| Fri | Review and interview drill: regression vs classification, leakage, MAE vs RMSE, precision vs recall, ROC-AUC | Leader |

**Hands-on task**
Build two models on public data: a regression model (for example house or used-car prices) and a classification model (for example customer churn or loan default). For each one, split the data properly, train a simple baseline and a better model, and report the right metrics. Done when:
- The test set is used only once, for the final scores, and nothing is fitted on test data.
- The regression results show MAE, RMSE and R2 next to a baseline that always predicts the average.
- The classification results show a confusion matrix, precision, recall, F1 and ROC-AUC, with 3 or 4 lines on which metric matters most for the business and why.

**Interview questions**
1. **What is the difference between supervised and unsupervised learning?** Supervised learning trains on labelled examples to predict a known target, such as a price or whether a customer will churn. Unsupervised learning finds structure in unlabelled data, such as customer segments.
2. **Why do we split data into training, validation and test sets?** The model learns from the training set, we tune our choices on the validation set, and the test set gives an honest final estimate on unseen data. Tuning on the test set makes the final score too optimistic.
3. **What is data leakage? Can you give an example?** Leakage is when information that will not be available at prediction time gets into training, so scores look better than real life. Examples are scaling with statistics from the whole dataset, or using a "refund issued" column to predict fraud.
4. **What is the difference between MAE and RMSE?** MAE is the average absolute error and treats all errors equally. RMSE squares the errors before averaging, so it punishes large errors more; both are in the units of the target.
5. **What is the difference between precision and recall?** Precision is the share of predicted positives that are correct, TP / (TP + FP), and recall is the share of real positives the model finds, TP / (TP + FN). Recall matters more for catching fraud or disease; precision matters more when false alarms are costly.
6. **Why is accuracy misleading on imbalanced data?** If only 2% of customers churn, a model that predicts "no churn" for everyone is 98% accurate but finds no churners. Precision, recall, F1 or PR-AUC show the real picture.
7. **What does ROC-AUC measure?** It measures how well the model ranks positives above negatives across all thresholds. 0.5 is random guessing and 1.0 is perfect.
8. **How would you explain a linear regression coefficient to a business user?** It is how much the prediction changes when that feature goes up by one unit, with the other features held the same. For example, each extra 100 square feet adds about 2 lakh rupees to the predicted price, if the model fits well.

## Week 9: Machine learning II: trees, ensembles and features

**Goal:** Build stronger models with tree ensembles, better features, pipelines and tuning, without leaking data.

**Topics**
- Decision trees: splits, Gini impurity, entropy, depth and overfitting
- Random forests (bagging) and gradient boosting (XGBoost, LightGBM); feature importance
- Bias and variance; cross-validation with `cross_val_score`
- Feature engineering: encoding categories, date features, ratios, binning and log transforms
- `Pipeline` and `ColumnTransformer`, so preprocessing stays inside cross-validation
- Hyperparameter tuning with `GridSearchCV` and `RandomizedSearchCV`
- Class imbalance: stratified splits, class weights and tuning the threshold

**Learn first (free)**
- [Intermediate Machine Learning](https://www.kaggle.com/learn/intermediate-machine-learning) (Kaggle Learn): all 7 lessons with exercises, from "Introduction" to "Data Leakage" (about 4 hours).
- [Feature Engineering](https://www.kaggle.com/learn/feature-engineering) (Kaggle Learn): lessons 1, 3 and 6 (what feature engineering is, creating features, target encoding) (about 2 hours).
- [Machine Learning](https://www.youtube.com/playlist?list=PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF) (YouTube, StatQuest): videos 46 (Decision and Classification Trees), 52 (Random Forests Part 1), 59 (Gradient Boost Part 1), 6 (Bias and Variance) and 2 (Cross Validation) (about 1 hour 15 minutes).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi option; videos 97 (decision trees), 120 (gradient boosting), 29 (machine learning pipelines) and 133 (imbalanced data and SMOTE).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Decision trees and random forests: train both on churn data, draw a shallow tree with `plot_tree`, and compare their test scores | Leader |
| Tue | Gradient boosting: train XGBoost or LightGBM on the same data and read its feature importance live | Sub-leader 1 |
| Wed | Feature engineering: add date features, ratios and encoded categories, and measure how much each one helps | Sub-leader 2 |
| Thu | Pipelines and tuning: wrap everything in a `Pipeline` with `ColumnTransformer` and tune it with `RandomizedSearchCV` | Sub-leader 1 |
| Fri | Review and interview drill: bagging vs boosting, overfitting in trees, cross-validation, leakage in pipelines, imbalance | Leader |

**Hands-on task**
Upgrade last week's classification model: put all preprocessing inside a `Pipeline`, add at least 4 engineered features, compare logistic regression, a random forest and a gradient boosting model with stratified 5-fold cross-validation, tune the best one, and set its decision threshold from the business cost. Done when:
- Nothing is fitted outside the pipeline, and the README says how this avoids leakage.
- One table shows each model's cross-validation mean and standard deviation, and the tuned model's test score.
- The feature-importance chart and the chosen threshold are each explained in 3 or 4 lines.

**Interview questions**
1. **How does a decision tree choose where to split?** It tries features and thresholds and picks the split that makes the child nodes purest, measured by Gini impurity or entropy. It keeps splitting until a limit such as maximum depth or minimum samples per leaf.
2. **What is the difference between bagging and boosting?** Bagging trains many models in parallel on random bootstrap samples and averages them, which mainly lowers variance, as in random forests. Boosting trains models one after another, each fixing the previous errors, which mainly lowers bias, as in gradient boosting and XGBoost.
3. **Why does a random forest usually beat a single decision tree?** Each tree sees a different bootstrap sample and a random subset of features at each split, so the trees make different mistakes. Averaging them cancels much of the error and reduces overfitting.
4. **What is the bias-variance trade-off?** Models that are too simple underfit (high bias), and models that are too complex overfit (high variance). We choose the complexity with the lowest error on unseen data, checked with cross-validation.
5. **What is k-fold cross-validation?** The data is split into k parts and the model is trained k times, each time tested on a different part, and the k scores are averaged. Every row is used for both training and testing, and the spread of the scores shows how stable the model is.
6. **How would you encode a city column with 500 different values?** One-hot encoding would add 500 sparse columns, so group rare cities into "Other", or use frequency or target encoding computed inside cross-validation. Libraries such as LightGBM and CatBoost can also handle categories directly.
7. **Why should preprocessing go inside a pipeline?** So that steps such as imputing and scaling are fitted only on the training folds during cross-validation. Fitting them on all the data first leaks information from the validation folds and inflates the scores.
8. **How would you handle a churn dataset where only 5% of customers churn?** Use a stratified split and metrics such as recall, precision, F1 or PR-AUC. Try class weights, or resampling on the training data only, and set the threshold from the cost of a missed churner against a wasted retention offer.

## Week 10: Clustering, forecasting and sharing your work

**Goal:** Find groups in unlabelled data, make a simple forecast, and turn an analysis into an app other people can use.

**Topics**
- k-means clustering: how it works, and choosing k with the elbow method and the silhouette score
- Customer segmentation with RFM (recency, frequency and monetary value)
- PCA for reducing dimensions and plotting high-dimensional data in 2D
- Time series basics: trend, seasonality, lags and moving averages
- Forecasting with regression on time features; splitting by time instead of at random
- Forecast metrics such as MAE and MAPE, compared with a naive baseline
- Streamlit: turning a notebook into a small interactive app and deploying it free on Streamlit Community Cloud

**Learn first (free)**
- [Machine Learning](https://www.youtube.com/playlist?list=PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF) (YouTube, StatQuest): videos 41 (K-means clustering) and 30 (Principal Component Analysis, Step-by-Step) (about 30 minutes).
- [Time Series](https://www.kaggle.com/learn/time-series) (Kaggle Learn): lessons 1 to 3 (linear regression with time series, trend and seasonality) (about 2.5 hours).
- [Get started with Streamlit](https://docs.streamlit.io/get-started) (Docs, Streamlit): installation, the fundamentals, and creating your first app (about 1.5 hours).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi option; videos 128 (k-means) and 47 (PCA part 1).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | k-means: segment customers by their RFM scores, choose k with an elbow plot, and describe each segment in business words | Leader |
| Tue | PCA: reduce a 10-feature dataset to 2 components and plot the customer segments in 2D | Sub-leader 1 |
| Wed | Time series: plot monthly sales, point out the trend and seasonality, and compare a naive forecast with a moving average | Sub-leader 2 |
| Thu | Streamlit: turn last week's model into an app with inputs and a prediction, and deploy it to Streamlit Community Cloud live | Sub-leader 2 |
| Fri | Review and interview drill: k-means vs KNN, choosing k, PCA, time-based splits, forecast baselines, deploying a model | Leader |

**Hands-on task**
Build two pieces for your capstone: a customer segmentation notebook with RFM features and k-means, giving each segment a name and a one-line description, and a 3-month sales forecast that beats a naive baseline on a time-based test period. Put one of them in a Streamlit app and deploy it. Done when:
- The segmentation has an elbow or silhouette plot and a table of segment sizes and averages.
- The forecast is trained only on earlier dates and reports its MAE next to the naive baseline's.
- The Streamlit app runs at a public link, and the README explains what it does and how to use it.

**Interview questions**
1. **How does k-means work?** It places k centroids, assigns every point to its nearest centroid, moves each centroid to the mean of its points, and repeats until the assignments stop changing. Scale the features first, because it works with distances.
2. **How do you choose k in k-means?** Plot the inertia against k and look for the elbow, and check the silhouette score. Then pick a k whose segments make business sense and are big enough to act on.
3. **What is the difference between k-means and KNN?** k-means is unsupervised: it groups unlabelled points into clusters. KNN is supervised: it predicts a label from the k nearest labelled examples.
4. **What is PCA, and when would you use it?** PCA creates new uncorrelated axes, called principal components, ordered by how much variance they capture, so you can keep only the first few. Use it to reduce dimensions, remove correlated features or plot data in 2D, after scaling the features.
5. **What is RFM segmentation?** It scores each customer on recency (how recently they bought), frequency (how often) and monetary value (how much they spend), then groups them into segments such as loyal, new, at-risk and lost.
6. **Why can't you split time series data at random?** A random split lets the model learn from the future while predicting the past, which is leakage. Train on earlier dates and test on later ones, or use rolling time-based validation.
7. **What are trend and seasonality?** Trend is the long-term rise or fall of a series. Seasonality is a pattern that repeats over a fixed period, such as weekend peaks or higher sales in the festival season.
8. **How would you make a model available to a business team?** Save the trained pipeline with `joblib`, wrap it in a small Streamlit app or an API, deploy it on a free tier, and write down its inputs, outputs and limits in a README.

## Week 11: Capstone project and resume

**Goal:** Finish, deploy and document one end-to-end data science project, and write a one-page resume around it.

**Topics**
- Choosing a capstone: a real business question, a public dataset and a clear user (for example churn for a telecom company, sales for a retailer or late deliveries for a logistics company)
- The end-to-end flow: SQL or pandas to clean the data, EDA with 5 insights, a model or forecast that beats a baseline, and a recommendation
- Project structure: notebooks, `app.py`, `requirements.txt` and a `.gitignore`
- A Streamlit app or a dashboard that a non-technical user can try
- A README that sells the project: the question, the data, the approach, results in numbers, limits and next steps
- A one-page ATS-friendly resume with 2 or 3 projects and measurable results
- Explaining the project in 2 minutes

**Learn first (free)**
- [Streamlit Community Cloud](https://docs.streamlit.io/deploy/streamlit-community-cloud) (Docs, Streamlit): read how to deploy, then put your capstone app online for free (about 45 minutes).
- [About the repository README file](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) (Docs, GitHub): read it, then write your capstone README (about 15 minutes).
- [Practical guide to writing FAANG-ready software engineer resumes](https://www.techinterviewhandbook.org/resume/) (Guide, Tech Interview Handbook): the whole guide; its advice on templates, content and keywords works for any fresher resume (about 45 minutes).
- [How To Write Data Science Project Description In Resumes](https://www.youtube.com/watch?v=qV72ZATVzDQ) (YouTube, Krish Naik): the whole video, then rewrite your project bullets (about 10 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Capstone kick-off: help each student pick a business question and a dataset, and show a well-structured project repository | Leader |
| Tue | From notebook to app: move the final model into `app.py` and deploy it on Streamlit Community Cloud live | Sub-leader 1 |
| Wed | Results and recommendation: turn model numbers into a business recommendation with an estimated impact | Sub-leader 2 |
| Thu | Resume clinic: rewrite 3 weak project bullets into strong ones with numbers, and paste the resume into a plain-text editor to check it reads cleanly | Sub-leader 1 |
| Fri | Review and interview drill: each student explains their project in 2 minutes, then answers questions on their choices, results and limits | Leader |

**Hands-on task**
Finish your capstone: cleaned data (with SQL or pandas), EDA with 5 insights, a model or forecast that beats a baseline, a Streamlit app or dashboard, and a README. Then write a one-page resume with the capstone as the first project, and get it reviewed by two classmates. Done when:
- The app or dashboard runs at a public link, and the repository has the notebooks, `requirements.txt` and a `.gitignore`.
- The README has the business question, the data source, the approach, a results table with the baseline, a recommendation and the limits.
- The resume is one page, saved as a PDF, links to GitHub, the live app and LinkedIn, and every project bullet has an action verb and a number.

**Interview questions**
1. **Can you walk me through your capstone project?** In about 2 minutes: the business question and who it helps, the data, how you cleaned and explored it, the model and why you chose it, the result in numbers against a baseline, your recommendation, and one thing you would do next.
2. **How did you choose your evaluation metric?** Tie it to the business cost, for example recall for churn because missing a churner costs more than an extra retention offer. Mention the baseline you compared against.
3. **What was the hardest part of your project?** Pick one real problem, such as messy dates, data leakage or class imbalance, and say what you tried, what worked and which number improved.
4. **How would you explain your result to a business manager?** One sentence on the finding and its impact in money or time, one simple chart, and the action you recommend, without terms like AUC unless they ask.
5. **What are the limits of your project?** Be honest: a small or old dataset, possible bias, a short test period or a simple model. Then say how you would fix each one with more time or data.
6. **How did you make sure your results are not just luck?** A test set used only once, cross-validation scores with their spread, a comparison with a baseline and, for a business claim, a confidence interval or an A/B test.
7. **How would this project run in production?** The data would refresh on a schedule with SQL, the model would be retrained regularly, and predictions would be logged. Accuracy and changes in the incoming data would be monitored, with an alert when they drift.
8. **Which skill on your resume are you strongest in?** Name one and prove it with a project, for example "SQL: my capstone's cleaning and retention analysis are 20 queries with window functions". List only skills you can answer follow-up questions on.

## Week 12: Mock interviews and revision

**Goal:** Practise every round of a fresher data interview and fix your weakest areas.

**Topics**
- How fresher data hiring often works in India: an online test (aptitude, SQL, Python and statistics), a live SQL or Python round, a statistics and ML round, a case study, and an HR round
- Live SQL rounds: thinking aloud, checking edge cases (NULLs, ties, duplicates) and testing on a few sample rows
- Case studies: turning a vague business question into metrics, hypotheses and the data you would need
- Guesstimates: breaking a market-size question into parts you can estimate
- Statistics and ML rapid fire from this roadmap's question bank
- HR and behavioural answers with the STAR method (situation, task, action, result)
- Mock interviews: leaders practise with TEN's AI Interviewer, and students interview each other in pairs using this roadmap's question bank

**Learn first (free)**
- [Behavioral interviews for Software Engineers: How to prepare](https://www.techinterviewhandbook.org/behavioral-interview/) (Guide, Tech Interview Handbook): read the whole page and prepare 5 STAR stories from your projects, internship and college life (about 45 minutes).
- [Introduction to Machine Learning Interviews Book](https://huyenchip.com/ml-interviews-book/) (Book, Chip Huyen): in Part II, answer out loud every question marked as easy (E) in chapter 7 (Machine learning workflows) and in section 8.1 (Classical machine learning) (about 3 hours).
- [SQL 50](https://leetcode.com/studyplan/top-sql-50/) (Practice, LeetCode): finish the study plan, then redo 10 of its problems against a 15-minute timer each (about 4 hours).
- [Machine Learning Glossary](https://developers.google.com/machine-learning/glossary) (Google for Developers): look up every term you could not explain in a mock interview and write your own one-line definition (about 1 hour across the week).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Live SQL round: students solve 3 interview-style queries in 30 minutes while thinking aloud, then the leader reviews two solutions | Leader |
| Tue | Statistics and ML rapid fire: 30 questions from weeks 6 to 10 answered in turns, then explain the 5 most-missed answers | Sub-leader 1 |
| Wed | Case study and guesstimate: "orders dropped 15% last week, find out why", then estimate how many cups of tea are sold in a big city in a day | Sub-leader 2 |
| Thu | HR round practice: tell me about yourself, strengths and weaknesses, and one STAR story each, practised in pairs with feedback | Sub-leader 2 |
| Fri | Review and interview drill: full mock interviews in pairs (15 minutes SQL and statistics, 10 minutes project, 5 minutes HR) with written feedback | Leader |

**Hands-on task**
Do at least 3 full mock interviews this week: leaders practise with TEN's AI Interviewer, and students interview each other in pairs using the questions from weeks 1 to 12, switching roles each time. Keep a revision file in `data-science-roadmap` with the questions you answered worst and your improved answers. Done when:
- You have done 3 mock interviews (leaders: at least 2 with TEN's AI Interviewer) and written down the feedback from each.
- The revision file has at least 15 improved answers covering every week, and it is pushed to GitHub.
- You can write 3 medium SQL queries in 30 minutes and answer 10 random questions from this roadmap in under 2 minutes each.

**Interview questions**
1. **Can you tell me about yourself?** In 60 to 90 seconds: your degree, college and year, the data skills you use (SQL, Python, statistics, ML), your best project with one result in numbers, your internship work at TEN, and why you want this role. Do not read out your whole resume.
2. **Why do you want to work in data science?** Link a real interest, such as enjoying finding the answer hidden in data, to proof such as your capstone. Then say what kind of business problems you want to solve at this company, which you should research before the interview.
3. **Orders dropped 15% last week. How would you find out why?** First check that the data is right (tracking or a broken pipeline). Then split the drop by date, city, platform, customer type and product to find where it happened, and check outside causes such as holidays, outages, price changes or a competitor's offer before suggesting a fix.
4. **How would you estimate how many cups of tea are sold in a big city in a day?** Break it into parts: the population, the share of people who buy tea outside home, cups per person per day, plus offices and travellers. State each assumption out loud, multiply, and check whether the final number makes sense.
5. **What are your strengths and weaknesses?** Give one strength with proof, such as "I explain data simply: I taught evening classes for 12 weeks". Give one real but fixable weakness and what you are doing about it.
6. **Mixed revision: what is the difference between a p-value and a confidence interval?** A p-value says how surprising the data would be if there were no effect. A confidence interval gives a range of believable values for the size of the effect, which is usually more useful for a decision.
7. **Mixed revision: how do you find the highest-paid employee in each department in SQL?** In a CTE, rank with `RANK() OVER (PARTITION BY department ORDER BY salary DESC)` and keep rank 1, which also keeps ties. Joining to a subquery of the maximum salary per department works too.
8. **Mixed revision: how do you prevent overfitting?** Use more data, a simpler model or regularisation, cross-validation, early stopping for boosting, and a test set you never touch until the end. For trees, limit the depth or the number of leaves.

## Fresher interview checklist
- [ ] I can write SQL with joins, GROUP BY, HAVING, subqueries, CTEs and window functions without looking up the syntax.
- [ ] I have solved all 50 problems in LeetCode's SQL 50 study plan.
- [ ] I can clean and reshape a messy dataset in pandas and explain every step.
- [ ] I can pick the right chart for a question and build a simple dashboard in Power BI or Looker Studio.
- [ ] I can explain mean vs median, standard deviation, the central limit theorem and confidence intervals in simple words.
- [ ] I can design an A/B test and explain p-values, type I and type II errors and statistical power.
- [ ] I can explain the ML workflow, data leakage, cross-validation and the bias-variance trade-off.
- [ ] I can pick and explain the right metric: MAE, RMSE, R2, precision, recall, F1 or ROC-AUC.
- [ ] I can explain decision trees, random forests, gradient boosting and k-means, and when I would use each.
- [ ] My capstone is live as a Streamlit app or a dashboard, and its README has a results table, a recommendation and its limits.
- [ ] My GitHub has at least 5 clean project notebooks from this roadmap, each with a README.
- [ ] My resume is one page, saved as a PDF, with project bullets that have numbers and links.
- [ ] I can walk through my capstone in 2 minutes and handle a case study or a guesstimate with a clear structure.
- [ ] I have done at least 3 mock interviews and fixed my 5 weakest answers.

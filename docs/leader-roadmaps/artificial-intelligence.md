# Artificial Intelligence

An AI/ML fresher in India (AI/ML engineer trainee, ML intern or junior data scientist) spends most days in Python: cleaning data, training and testing models, and turning a model into a small app or API that others can use. They are expected to explain why a model works or fails, not just run code. This roadmap goes from Python basics through data analysis, the maths you need, classical machine learning, deep learning with PyTorch, computer vision, NLP and LLM apps, and ends with one deployed capstone project, a resume and mock interviews.

**By the end of week 12 you and your students can:**
- Load, clean and explore a real dataset with pandas, Matplotlib and Seaborn, and explain what it shows.
- Train, tune and evaluate regression, classification and clustering models with scikit-learn, and pick the right metric for the problem.
- Build and train neural networks in PyTorch, including an image classifier with transfer learning and a fine-tuned Hugging Face text model.
- Build an LLM app that uses embeddings, vector search and retrieval-augmented generation (RAG), with a Gradio interface.
- Show one deployed capstone project on GitHub and Hugging Face, with a clear README and real results, on a one-page resume.
- Answer common fresher AI/ML technical, project and HR interview questions clearly, in one to two minutes each.

## Before week 1
- Any laptop with 8 GB RAM is enough. You do not need your own GPU: heavy training runs on the free GPUs in Google Colab and Kaggle.
- Install [Python](https://www.python.org/downloads/) 3.12 or newer, [Visual Studio Code](https://code.visualstudio.com/) with its Python and Jupyter extensions, and [Git](https://git-scm.com/install/). If a library will not install on the newest Python, use the version just before it.
- Open [Google Colab](https://colab.research.google.com/) with your Google account and go through the "Welcome to Colab" notebook. Learn to run cells and to turn on a free GPU from the Runtime menu with "Change runtime type".
- Make a free [Kaggle](https://www.kaggle.com/) account for datasets, courses and free GPU notebooks. If Kaggle asks you to verify your phone number before you can use a GPU, do it once in your settings.
- Make a free [Hugging Face](https://huggingface.co/join) account now and verify your email. Under the rules in late 2026, free accounts that are more than 30 days old can host up to 2 Gradio demos on ZeroGPU Spaces, and you need one in weeks 10 and 11.
- Make a free [GitHub](https://github.com/signup) account with a professional username based on your real name, and create one public repository, `ai-roadmap`, for all weekly tasks.

## Week 1: Python for AI and your workspace

**Goal:** Write clean Python in Colab notebooks and use NumPy arrays instead of slow loops.

**Topics**
- Colab and Jupyter notebooks: code and Markdown cells, running cells in order, restarting the runtime, saving to Drive and GitHub
- Python types: `int`, `float`, `str`, `bool` and `None`; type conversion and f-strings
- Lists, tuples, dictionaries and sets; indexing, slicing and list comprehensions
- Conditions, loops and functions with default arguments and return values
- Classes and objects: `__init__`, attributes, methods and `self`
- Modules and packages: `import`, `pip install`, reading error messages and using `help()`
- NumPy arrays: `shape`, `dtype`, `reshape`, indexing and boolean masks
- Vectorisation and broadcasting: replacing Python loops with whole-array operations

**Learn first (free)**
- [Python](https://www.kaggle.com/learn/python) (Kaggle Learn): do all 7 lessons with their exercises, from "Hello, Python" to "Working with External Libraries" (about 5 hours).
- [Python Tutorial For Beginners in Hindi - Complete Python Course](https://www.youtube.com/watch?v=UrsmFxEIp5k) (Hindi, YouTube, CodeWithHarry): Hindi option instead of the Kaggle lessons. Watch from the start to 5:34:55 (chapters 0 to 8), then chapter 10, Object Oriented Programming (6:42:22 to 7:07:11); skip the practice sets if you are short of time (about 4 to 5 hours).
- [Python OOP Tutorial 1: Classes and Instances](https://www.youtube.com/watch?v=ZDa-Z5JzLYM) (YouTube, Corey Schafer): the whole video, for classes, `__init__` and `self` (about 15 minutes).
- [NumPy: the absolute basics for beginners](https://numpy.org/doc/stable/user/absolute_beginners.html) (Docs, NumPy): read from the section that explains what an array is down to "Transposing and reshaping a matrix", and run every example in Colab (about 1.5 hours).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Colab and Python basics: build a marks calculator for 5 students in a new Colab notebook | Leader |
| Tue | Lists, dictionaries and loops: store a class list as a list of dicts and find the topper in each subject | Sub-leader 1 |
| Wed | Functions and classes: turn the marks code into a `Student` class with a `percentage()` method | Sub-leader 2 |
| Thu | NumPy and vectorisation: time a Python loop against `np.sum` on 1 million numbers, then show broadcasting | Sub-leader 1 |
| Fri | Review and interview drill: list vs tuple vs dict, mutability, classes, why NumPy is fast, broadcasting | Leader |

**Hands-on task**
Build a "student marks analyser" notebook: store marks for at least 20 students in 5 subjects with lists and dicts, use functions and one class to compute totals, percentages and grades, then redo the calculations with NumPy arrays and compare the time taken. Push it to your `ai-roadmap` GitHub repository. Done when:
- The notebook runs from top to bottom without errors after restarting the runtime.
- It has at least 3 functions, 1 class and 1 list comprehension.
- The NumPy version gives the same results as the loop version and prints the time taken by both.
- The repository README has one line about what the notebook does.

**Interview questions**
1. **What is the difference between a list and a tuple in Python?** A list is mutable, so you can add, remove or change items, while a tuple cannot be changed after it is created. Tuples are a little faster, can be dictionary keys, and suit fixed data such as (latitude, longitude).
2. **What is the difference between mutable and immutable objects in Python?** Mutable objects such as lists, dicts and sets can be changed in place. Immutable objects such as int, float, str and tuple cannot; any "change" creates a new object.
3. **How is a dictionary different from a list, and why is lookup by key fast?** A dictionary maps unique keys to values, while a list is an ordered sequence accessed by position. A dictionary uses a hash table, so lookup by key takes constant time on average, while searching a list for a value takes linear time.
4. **What is a list comprehension, and can you give an example?** It builds a new list from a loop and an optional condition in one line, for example `[x * x for x in range(10) if x % 2 == 0]`. It is shorter and usually a little faster than a `for` loop with `append`.
5. **What do `__init__` and `self` do in a Python class?** `__init__` is the constructor; it runs when an object is created and sets its starting attributes. `self` refers to the current object, so its methods can read and change that object's own data.
6. **Why is NumPy faster than Python lists for numerical work?** NumPy stores numbers of one type in one continuous block of memory and runs operations on the whole array in optimised C code, which is called vectorisation. Python lists hold separate objects, and a Python loop handles them one at a time.
7. **What is broadcasting in NumPy?** Broadcasting lets NumPy combine arrays of different shapes by stretching dimensions of size 1 without copying data. For example, adding an array of shape (3,) to one of shape (4, 3) adds it to every row.
8. **How would you handle an error such as a missing file in Python?** Put the risky code in a `try` block, catch the specific error such as `FileNotFoundError`, and show a clear message or use a fallback. Avoid a bare `except`, which hides real bugs, and use a `with` block so files are always closed.

## Week 2: Working with data

**Goal:** Load, clean, explore and plot a real dataset with pandas, Matplotlib and Seaborn, and write down what it shows.

**Topics**
- pandas `Series` and `DataFrame`; reading files with `read_csv` and `read_excel`; `head`, `info` and `describe`
- Selecting data with `loc`, `iloc` and boolean filters; sorting, renaming and adding columns
- `groupby` with `agg`, `value_counts` and `pivot_table`; combining tables with `merge` and `concat`
- Missing values with `isna`, `dropna` and `fillna` (mean, median, mode); duplicates and wrong data types
- Exploratory data analysis (EDA): univariate, bivariate and multivariate analysis; outliers with box plots and the IQR rule
- Matplotlib and Seaborn: histogram, bar chart, box plot, scatter plot, line chart and correlation heatmap
- Finding datasets on Kaggle, reading the data card and checking the licence

**Learn first (free)**
- [Pandas](https://www.kaggle.com/learn/pandas) (Kaggle Learn): do all 6 lessons with their exercises, from "Creating, Reading and Writing" to "Renaming and Combining" (about 4 hours).
- [Data Visualization](https://www.kaggle.com/learn/data-visualization) (Kaggle Learn): lessons 1 to 5, from "Hello, Seaborn" to "Distributions" (about 2 hours).
- [Python Pandas Tutorial in Hindi](https://www.youtube.com/watch?v=RhEjmHeDNoA) (Hindi, YouTube, CodeWithHarry): Hindi option for the pandas basics; watch the whole video on Series, DataFrames and reading and writing CSV and Excel files (about 1 hour 5 minutes).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): videos 19 to 21 (Understanding Your Data, EDA using Univariate Analysis, EDA using Bivariate and Multivariate Analysis) and videos 35 and 36 (handling missing data) (about 2 hours 20 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | pandas basics: load a Kaggle CSV (for example IPL matches or used cars) and explore it with `head`, `info`, `describe` and `loc` | Leader |
| Tue | Cleaning data: count missing values and duplicates in the same dataset and fix them with `fillna`, `dropna` and `astype` | Sub-leader 1 |
| Wed | groupby and merge: average value per category with `groupby`, then `merge` in a small lookup table | Sub-leader 2 |
| Thu | Charts with Seaborn: histogram, box plot, scatter plot and a correlation heatmap from the same dataset, and what each one tells us | Sub-leader 2 |
| Fri | Review and interview drill: `loc` vs `iloc`, handling missing values, `merge` vs `concat`, reading a box plot, correlation | Leader |

**Hands-on task**
Pick a public Kaggle dataset with at least 1,000 rows and 8 columns (for example IPL matches, used cars or food delivery) and write an EDA notebook: clean it, answer 5 questions with `groupby` and charts, and write your answers in Markdown cells. Also publish it as a public Kaggle notebook. Done when:
- Missing values and duplicates are counted before and after cleaning, and each fix is explained in one line.
- There are at least 6 charts (histogram, box plot, bar chart, scatter plot, heatmap and one more), each with a title and axis labels.
- The notebook ends with 5 insights written in plain English.
- The notebook and a link to the dataset page are pushed to GitHub.

**Interview questions**
1. **What is the difference between `loc` and `iloc` in pandas?** `loc` selects rows and columns by label, while `iloc` selects them by integer position. A `loc` slice includes the end label, but an `iloc` slice excludes the end position.
2. **How do you handle missing values in a dataset?** First find how many values are missing and why. Drop rows or columns only if you lose very little data; otherwise fill numbers with the median or mean, categories with the mode or "Unknown", and add a "was missing" flag if the gap itself may matter. Fit the filling step on the training data only.
3. **What is the difference between `merge`, `join` and `concat`?** `merge` combines two DataFrames on matching key columns, like a SQL join (inner, left, right or outer). `join` does the same using the index, and `concat` simply stacks DataFrames by rows or columns without matching keys.
4. **What does `groupby` do in pandas?** It splits the data into groups by one or more columns, applies a function such as mean or count to each group, and combines the results. For example, `df.groupby("city")["price"].mean()` gives the average price in each city.
5. **What is EDA and why is it done before building a model?** Exploratory data analysis uses summaries and charts to understand distributions, relationships, missing values, outliers and data errors. It guides cleaning, feature choice and model choice, and catches problems such as data leakage early.
6. **How would you detect and treat outliers in a salary column?** Use a box plot or the IQR rule (below Q1 minus 1.5 times IQR or above Q3 plus 1.5 times IQR), or z-scores above about 3. Then check whether they are errors or real values: fix or remove errors, and cap, log-transform or keep real extremes depending on the model.
7. **What is the difference between a histogram and a bar chart?** A histogram shows the distribution of one numeric variable by grouping values into ranges called bins. A bar chart compares a value across separate categories, such as average sales per city.
8. **What does a correlation of 0.9 between two features tell you?** They have a strong positive linear relationship: when one rises, the other usually rises too. It does not prove cause and effect, and two highly correlated features can be redundant for some models.

## Week 3: Maths for machine learning

**Goal:** Understand the vectors, probability, statistics and derivatives that machine learning uses, and compute each of them in NumPy.

**Topics**
- Vectors and matrices as tables of numbers; rows are samples and columns are features
- Dot product, vector length and cosine similarity; matrix multiplication and transpose with `@` and `.T` in NumPy
- Probability basics, independent events and conditional probability
- Bayes' theorem with a medical test or spam filter example
- Mean, median, mode, variance, standard deviation and percentiles
- Distributions: normal, uniform and binomial; the 68-95-99.7 rule
- Derivatives as slope, partial derivatives and the gradient; the chain rule
- The idea of gradient descent: small steps downhill on a loss curve, with the step size set by the learning rate

**Learn first (free)**
- [Essence of linear algebra](https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab) (YouTube, 3Blue1Brown): chapters 1 to 4 (Vectors to Matrix multiplication as composition) and chapter 9 (Dot products and duality) (about 55 minutes).
- [Statistics Fundamentals](https://www.youtube.com/playlist?list=PLblh5JKOoLUK0FLuzwntyYI10UQFUhsY9) (YouTube, StatQuest): videos 1, 2, 3, 7, 20 and 21 (histograms, probability distributions, the normal distribution, mean, variance and standard deviation, conditional probabilities, Bayes' theorem) (about 55 minutes).
- [Calculus](https://d2l.ai/chapter_preliminaries/calculus.html) (Book, Dive into Deep Learning): read the parts on derivatives, gradients and the chain rule and run the small code examples; skip anything that feels like a proof (about 1 hour).
- [Maths for Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_RmvbYFaaeLY28cWeqV-3vADST) (Hindi, YouTube, CampusX): Hindi option; video 16 (vectors in linear algebra) and video 14 (joint, marginal and conditional probability and Bayes' theorem) (about 2 hours 50 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Vectors and matrices: store 3 students' marks as a matrix and compute weighted totals with a dot product and `@` | Leader |
| Tue | Probability and Bayes: work out on the board how likely a spam-flagged email is to be spam, then check it with a small simulation in Python | Sub-leader 1 |
| Wed | Statistics: compute mean, median, variance and standard deviation of exam scores by hand and with NumPy, then plot a normal curve | Sub-leader 2 |
| Thu | Derivatives and gradient descent: minimise `y = (x - 3)**2` with a 10-line gradient descent loop and plot every step | Sub-leader 1 |
| Fri | Review and interview drill: dot product, Bayes' theorem, variance vs standard deviation, mean vs median, what a gradient is | Leader |

**Hands-on task**
Make a "maths for ML" notebook that shows each idea with NumPy: dot product and matrix multiplication, mean, variance and standard deviation by formula and with NumPy, one Bayes' theorem example, and gradient descent that finds the minimum of a simple curve. Under each cell, write one line that explains the idea in your own words. Done when:
- Your formula results and the NumPy results match for at least 4 calculations.
- The gradient descent cell prints x at each step and gets within 0.01 of the true minimum.
- One chart compares three learning rates: too small, good and too large.
- The notebook is pushed to GitHub.

**Interview questions**
1. **What is a dot product and where is it used in machine learning?** The dot product multiplies two vectors element by element and adds the results to give one number. It appears in linear models (weights times features), in every neural network layer and in similarity between embeddings.
2. **What is the difference between variance and standard deviation?** Variance is the average of the squared distances from the mean. Standard deviation is the square root of variance, so it is in the same units as the data and easier to read.
3. **What is conditional probability, and what does Bayes' theorem say?** Conditional probability P(A given B) is the chance of A when we know B has happened, equal to P(A and B) divided by P(B). Bayes' theorem turns it around: P(A given B) = P(B given A) times P(A) divided by P(B), so we can update a belief with new evidence.
4. **How would you check whether a feature is normally distributed?** Plot a histogram and a Q-Q plot and look at the skewness: a symmetric bell shape and points close to the Q-Q line suggest a normal distribution. For a formal check use a test such as Shapiro-Wilk, remembering that with very large samples even tiny differences look significant.
5. **What is a normal distribution and what is the 68-95-99.7 rule?** It is a symmetric bell-shaped distribution described by its mean and standard deviation. About 68% of values lie within 1 standard deviation of the mean, 95% within 2 and 99.7% within 3.
6. **What is the difference between mean and median, and when is the median better?** The mean is the average, and the median is the middle value after sorting. The median is better for skewed data with outliers, such as salaries, because a few very large values pull the mean up.
7. **What is a gradient?** A gradient is the vector of partial derivatives of a function with respect to each of its inputs or parameters. It points in the direction of steepest increase, so gradient descent steps the opposite way to reduce the loss.
8. **What happens if the learning rate in gradient descent is too high or too low?** If it is too high, the steps overshoot the minimum and the loss jumps around or blows up. If it is too low, training is very slow and may stop before reaching a good minimum.

## Week 4: Machine learning basics and regression

**Goal:** Follow the full supervised learning workflow and build, evaluate and explain a linear regression model.

**Topics**
- What machine learning is; supervised, unsupervised and reinforcement learning; regression vs classification
- Features, labels, training and inference; the ML workflow from problem and data to model, evaluation and deployment
- Train, validation and test split with `train_test_split`, and why the test set is used only once
- Linear regression: `y = mx + c`, weights and bias, more than one feature
- Cost function (mean squared error) and gradient descent: batch, stochastic and mini-batch
- The scikit-learn API: `fit`, `predict` and `score`; `LinearRegression` and `SGDRegressor`
- Regression metrics: MAE, MSE, RMSE, R2 and adjusted R2
- A first look at underfitting and overfitting

**Learn first (free)**
- [Linear regression](https://developers.google.com/machine-learning/crash-course/linear-regression) (Google Machine Learning Crash Course): the whole module, including loss, gradient descent and hyperparameters, with its interactive exercises (about 80 minutes).
- [Machine Learning](https://www.youtube.com/playlist?list=PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF) (YouTube, StatQuest): video 1 (A Gentle Introduction to Machine Learning), video 10 (Linear Regression, Clearly Explained!!!) and video 56 (Gradient Descent, Step-by-Step) (about 65 minutes).
- [Intro to Machine Learning](https://www.kaggle.com/learn/intro-to-machine-learning) (Kaggle Learn): lessons 1 to 5, from "How Models Work" to "Underfitting and Overfitting", with exercises (about 2 hours).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi option; videos 3 (types of machine learning), 50 (simple linear regression), 52 (regression metrics) and 57 (gradient descent from scratch) (about 3 hours 45 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | What ML is and the workflow: split a house-price dataset (for example `fetch_california_housing` in scikit-learn) into train and test sets in Colab and explain why | Leader |
| Tue | Linear regression and the cost function: fit a line to 10 points by hand, then with `LinearRegression`, and compare the MSE | Sub-leader 1 |
| Wed | Gradient descent from scratch: code it in NumPy for one feature and watch the loss fall every epoch | Sub-leader 2 |
| Thu | Regression metrics: compute MAE, MSE, RMSE and R2 for the house-price model and explain each one in the units of the price | Sub-leader 2 |
| Fri | Review and interview drill: supervised vs unsupervised, regression vs classification, train-test split, MAE vs RMSE, R2, overfitting | Leader |

**Hands-on task**
Predict prices with linear regression on a house-price or used-car dataset (your week 2 dataset works if it has a numeric target): write gradient descent from scratch in NumPy, then train scikit-learn's `LinearRegression` on the same split and compare the two. Scale the features first so that gradient descent converges. Done when:
- The data is split with a fixed `random_state`, and the test set is used only for the final scores.
- Your gradient descent and `LinearRegression` reach a similar test RMSE, and a chart shows the training loss going down.
- A results table shows MAE, RMSE and R2 on the test set, with one sentence explaining each in the units of the target.
- The notebook is pushed to GitHub with a short "What I learned" section in the README.

**Interview questions**
1. **What is the difference between supervised and unsupervised learning?** Supervised learning trains on labelled data, where each example has the correct answer, to predict labels for new data, as in regression and classification. Unsupervised learning finds structure in unlabelled data, such as groups (clustering) or fewer dimensions (PCA).
2. **What is the difference between regression and classification?** Regression predicts a continuous number, such as a house price. Classification predicts a category, such as spam or not spam.
3. **Why do we split data into training, validation and test sets?** The model learns from the training set, we tune settings such as hyperparameters on the validation set, and the test set gives a final, unbiased estimate on unseen data. If we tune on the test set, the final score becomes too optimistic.
4. **What is a cost function in linear regression?** It measures how wrong the model's predictions are on the training data, usually as the mean squared error. Training means finding the weights and bias that make this cost as small as possible.
5. **What is the difference between MAE, MSE and RMSE?** MAE is the average absolute error and treats all errors equally. MSE averages squared errors, so large errors count much more, and RMSE is its square root, which brings it back to the units of the target.
6. **What does R2 mean, and can it be negative?** R2 is the share of the variation in the target that the model explains: 1 is perfect and 0 means no better than always predicting the mean. On test data it can be negative when the model does worse than predicting the mean.
7. **What is the difference between batch, stochastic and mini-batch gradient descent?** Batch gradient descent uses all training examples for each update, which is stable but slow on big data. Stochastic gradient descent uses one example per update, which is fast but noisy, and mini-batch uses small groups such as 32 examples, the usual middle path.
8. **How would you check whether your linear regression model is overfitting?** Compare the error on the training data with the error on validation data; a much lower training error points to overfitting. Cross-validation and learning curves confirm it, and more data, fewer features or regularisation can fix it.

## Week 5: Classification

**Goal:** Train and compare the main classification algorithms and judge them with the right metrics, especially when one class is rare.

**Topics**
- Logistic regression: the sigmoid function, probability output, decision threshold and log loss
- k-nearest neighbours (KNN) and why feature scaling matters for it
- Decision trees: Gini impurity, entropy, information gain and maximum depth
- Random forests: bagging, random feature subsets and feature importance
- The idea of support vector machines (margin and kernels) and Naive Bayes for text
- Confusion matrix (TP, FP, TN, FN), accuracy, precision, recall and F1 score
- ROC curve, ROC-AUC and choosing a threshold
- Class imbalance: stratified split, `class_weight="balanced"`, oversampling and SMOTE, and choosing the right metric

**Learn first (free)**
- [Logistic Regression](https://developers.google.com/machine-learning/crash-course/logistic-regression) (Google Machine Learning Crash Course): the whole module on the sigmoid function, log loss and regularisation (about 35 minutes).
- [Classification](https://developers.google.com/machine-learning/crash-course/classification) (Google Machine Learning Crash Course): the whole module on thresholds, the confusion matrix, accuracy, precision, recall, ROC and AUC (about 70 minutes).
- [Machine Learning](https://www.youtube.com/playlist?list=PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF) (YouTube, StatQuest): videos 16 (Logistic Regression), 3 (The Confusion Matrix), 4 (Sensitivity and Specificity), 23 (ROC and AUC), 43 (K-nearest neighbors), 46 (Decision and Classification Trees) and 52 (Random Forests Part 1); add 44 (Naive Bayes) and 72 (Support Vector Machines Part 1) if you have time (about 1 hour 20 minutes, plus 35 minutes optional).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi option; videos 72 (sigmoid function), 76 (accuracy and confusion matrix), 77 (precision, recall and F1 score), 97 (decision trees) and 133 (imbalanced data and SMOTE) (about 3 hours 50 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Logistic regression: predict Titanic survival or loan approval in Colab and show how moving the threshold changes the predictions | Leader |
| Tue | KNN and decision trees: train both on the same data, scale the features for KNN, and draw the tree with `plot_tree` | Sub-leader 1 |
| Wed | Random forest, SVM and Naive Bayes: train all five models and compare them in one table with a few lines of code each | Sub-leader 2 |
| Thu | Metrics and imbalance: build a confusion matrix and ROC curve on an imbalanced fraud-style dataset made with `make_classification`, then retrain with `class_weight="balanced"` | Sub-leader 1 |
| Fri | Review and interview drill: precision vs recall, F1, ROC-AUC, Gini vs entropy, random forest vs single tree, class imbalance | Leader |

**Hands-on task**
Build a classifier for an imbalanced problem from Kaggle, such as loan default, customer churn or credit card fraud: train logistic regression, KNN, a decision tree and a random forest, compare them, and deal with the imbalance. Choose the metric that matters most for the business and justify it. Done when:
- The split is stratified, and one table compares the 4 models on precision, recall, F1 and ROC-AUC on the test set.
- A confusion matrix and an ROC curve are plotted for the best model.
- At least one imbalance fix (`class_weight`, oversampling or SMOTE) is tried and its effect on recall is shown.
- The README explains in 3 or 4 lines why you chose your main metric, and the notebook is pushed to GitHub.

**Interview questions**
1. **What is the difference between precision and recall?** Precision is the share of predicted positives that are truly positive, TP / (TP + FP), and recall is the share of actual positives the model finds, TP / (TP + FN). Recall matters more in cancer screening, while precision matters more when false alarms are costly, such as blocking real emails as spam.
2. **Why is accuracy a poor metric for imbalanced data?** If only 1% of transactions are fraud, a model that always says "not fraud" is 99% accurate but catches no fraud. Precision, recall, F1, PR-AUC or ROC-AUC show the real picture.
3. **What is the F1 score?** F1 is the harmonic mean of precision and recall: 2 times precision times recall, divided by (precision plus recall). It is high only when both are high, so it is useful on imbalanced data.
4. **Why is it called logistic regression if it is used for classification?** It fits a linear equation, as in regression, and passes the result through the sigmoid function to get a probability between 0 and 1. A threshold, usually 0.5, then turns that probability into a class.
5. **What does ROC-AUC tell you?** The ROC curve plots the true positive rate against the false positive rate at every threshold, and AUC is the area under that curve. An AUC of 0.5 is random guessing and 1.0 is perfect; it measures how well the model ranks positives above negatives.
6. **How does a decision tree decide where to split?** At each node it tries features and thresholds and picks the split that makes the child nodes purest, measured by Gini impurity or entropy (information gain). It keeps splitting until a stopping rule such as maximum depth or minimum samples per leaf.
7. **Why does a random forest usually beat a single decision tree?** A random forest trains many trees on bootstrap samples, each split choosing from a random subset of features, and combines their votes. This lowers variance and overfitting because the errors of different trees partly cancel out.
8. **How would you handle class imbalance in a fraud detection problem?** Use a stratified split and metrics such as recall, precision, F1 or PR-AUC instead of accuracy. Try class weights, oversampling the minority class (for example SMOTE on the training data only) or undersampling, then tune the decision threshold to the cost of missed fraud versus false alarms.

## Week 6: Better models and unsupervised learning

**Goal:** Make models generalise better with regularisation, cross-validation, pipelines and tuning, and find structure in unlabelled data with k-means and PCA.

**Topics**
- Bias and variance, overfitting and underfitting, and learning curves
- L1 (lasso) and L2 (ridge) regularisation and what they do to the weights
- k-fold and stratified cross-validation with `cross_val_score`
- Feature engineering: one-hot and ordinal encoding, date features and log transform; scaling with `StandardScaler` and `MinMaxScaler`
- Data leakage, and how `Pipeline` and `ColumnTransformer` prevent it
- Hyperparameter tuning with `GridSearchCV` and `RandomizedSearchCV`
- Bagging vs boosting; gradient boosting and the idea of XGBoost
- Unsupervised learning: k-means clustering with the elbow method, and PCA for dimensionality reduction

**Learn first (free)**
- [Intermediate Machine Learning](https://www.kaggle.com/learn/intermediate-machine-learning) (Kaggle Learn): all 7 lessons with exercises, from "Introduction" to "Data Leakage" (about 4 hours).
- [Getting Started](https://scikit-learn.org/stable/getting_started.html) (Docs, scikit-learn): read the whole page on estimators, pre-processors, pipelines, model evaluation and automatic parameter searches, and run the examples (about 30 minutes).
- [Machine Learning](https://www.youtube.com/playlist?list=PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF) (YouTube, StatQuest): videos 6 (Bias and Variance), 2 (Cross Validation), 25 (Ridge Regression), 26 (Lasso Regression), 59 (Gradient Boost Part 1), 41 (K-means clustering) and 30 (Principal Component Analysis, Step-by-Step) (about 1 hour 30 minutes).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi option; videos 62 (bias-variance trade-off), 63 (ridge regression part 1), 67 (lasso regression), 29 (machine learning pipelines), 120 (gradient boosting), 128 (k-means) and 47 (PCA part 1) (about 3 hours 15 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Bias, variance and regularisation: fit polynomial models of degree 1, 3 and 15, then ridge and lasso, and compare train and test errors | Leader |
| Tue | Cross-validation and pipelines: build a `Pipeline` with `ColumnTransformer` (impute, scale, one-hot) and score it with 5-fold cross-validation | Sub-leader 1 |
| Wed | Tuning and boosting: tune a random forest with `GridSearchCV`, then try gradient boosting or XGBoost on the same data | Sub-leader 2 |
| Thu | k-means and PCA: segment mall customers by income and spending score with k-means and an elbow plot, then show the clusters in 2D with PCA | Sub-leader 2 |
| Fri | Review and interview drill: bias vs variance, L1 vs L2, data leakage, bagging vs boosting, k-means vs KNN, PCA | Leader |

**Hands-on task**
Upgrade your week 5 classifier: rebuild it as one scikit-learn `Pipeline` with `ColumnTransformer`, score it with stratified 5-fold cross-validation, tune it with `GridSearchCV` or `RandomizedSearchCV`, and add a gradient boosting model. In a second short notebook, segment customers with k-means and plot the clusters with PCA. Done when:
- All preprocessing sits inside the pipeline, nothing is fitted on the full data before the split, and the README says how this avoids leakage.
- A table shows the cross-validation mean and standard deviation before and after tuning, plus the tuned model's test score.
- The best pipeline is saved with `joblib`, loaded again and used for one prediction.
- The k-means notebook has an elbow plot, a 2D PCA scatter plot coloured by cluster and one line describing each cluster, and both notebooks are on GitHub.

**Interview questions**
1. **What is the bias-variance trade-off?** Bias is error from a model that is too simple and misses patterns (underfitting); variance is error from a model that follows the training data too closely (overfitting). A more complex model lowers bias but raises variance, so we look for the balance with the lowest error on unseen data.
2. **What is the difference between L1 and L2 regularisation?** Both add a penalty on large weights to the loss to reduce overfitting. L1 (lasso) uses the sum of absolute weights and can push some weights to exactly zero, so it also selects features, while L2 (ridge) uses the sum of squared weights and shrinks all of them smoothly.
3. **What is k-fold cross-validation and why is it better than one train-test split?** The data is split into k parts, and the model is trained k times, each time testing on a different part and training on the rest; the k scores are averaged. Every row is used for both training and testing, so the estimate is more reliable and comes with a spread.
4. **What is data leakage, and can you give an example?** Data leakage happens when information that will not be available at prediction time gets into training, so validation scores look better than real performance. Examples are scaling or imputing on the whole dataset before splitting, or using a column like "refund issued" to predict fraud.
5. **What is the difference between bagging and boosting?** Bagging trains many models in parallel on random bootstrap samples and averages them, which mainly reduces variance, as in random forest. Boosting trains models one after another, each fixing the errors of the previous ones, which mainly reduces bias, as in gradient boosting and XGBoost.
6. **How would you encode a categorical column such as city with 500 different values?** One-hot encoding would create 500 sparse columns, so group rare cities into "Other" first, or use frequency encoding or target encoding computed inside cross-validation to avoid leakage. Tree-based libraries such as LightGBM and CatBoost can also handle categories directly.
7. **How does k-means work, and how do you choose k?** It places k centroids, assigns every point to its nearest centroid, moves each centroid to the mean of its points, and repeats until the assignments stop changing. You choose k with the elbow method (inertia against k) or the silhouette score, together with business sense.
8. **What is PCA and when would you use it?** PCA finds new axes, called principal components, that capture the most variance in the data, so you can keep only the top few. Use it to reduce dimensions, remove correlated features, speed up models or plot high-dimensional data in 2D, and scale the features first.

## Week 7: Neural networks with PyTorch

**Goal:** Understand how a neural network learns and write a full PyTorch training loop for an MNIST digit classifier.

**Topics**
- From perceptron to multi-layer network: neurons, weights, bias and layers
- Activation functions: sigmoid, tanh, ReLU and softmax, and why non-linearity is needed
- Loss functions: mean squared error for regression and cross-entropy for classification
- Forward pass and backpropagation with the chain rule; vanishing gradients
- Optimisers: SGD, SGD with momentum and Adam; the learning rate
- Batches, iterations and epochs
- PyTorch 2.x basics: tensors, `autograd`, `nn.Module`, `Dataset` and `DataLoader`, and moving work to a GPU with `.to(device)`
- The training loop: forward pass, loss, `zero_grad()`, `backward()` and `step()`; evaluation with `model.eval()` and `torch.no_grad()`

**Learn first (free)**
- [Neural networks](https://www.youtube.com/playlist?list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi) (YouTube, 3Blue1Brown): videos 1 to 4, from "But what is a neural network?" to "Backpropagation calculus" (about 1 hour).
- [Learn the Basics](https://docs.pytorch.org/tutorials/beginner/basics/intro.html) (Docs, PyTorch): all parts from "Tensors" to "Save, Load and Use Model", running each one in Colab with its "Run in Google Colab" link (about 3 hours).
- [The spelled-out intro to neural networks and backpropagation: building micrograd](https://www.youtube.com/watch?v=VMj-3S1tku0) (YouTube, Andrej Karpathy): optional stretch for leaders who want to see backpropagation built from scratch in plain Python (about 2.5 hours).
- [Practical Deep Learning using PyTorch](https://www.youtube.com/playlist?list=PLKnIA16_Rmvboy8bmDCjwNHgTaYH2puK7) (Hindi, YouTube, CampusX): Hindi option; videos 2 to 5 (tensors, autograd, the training pipeline, the `nn` module) and video 7 (building an ANN); keep videos 11 and 12 for week 8 (about 4 hours).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Neurons, layers and activations: do one forward pass of a tiny 2-layer network by hand on the board, then repeat it in NumPy | Leader |
| Tue | PyTorch tensors and autograd: create tensors, move them to the Colab GPU, and get the gradient of `y = x**2` with `backward()` | Sub-leader 1 |
| Wed | Loss, backpropagation and optimisers: train the same small network with SGD and with Adam and compare the loss curves | Sub-leader 2 |
| Thu | The training loop: build an MNIST classifier with `nn.Module` and `DataLoader` and train it live for 3 epochs | Sub-leader 1 |
| Fri | Review and interview drill: activation functions, backpropagation, epochs vs batches, SGD vs Adam, vanishing gradients, overfitting | Leader |

**Hands-on task**
Train an MNIST (or Fashion-MNIST) classifier in PyTorch with your own training loop: at least 2 hidden layers, ReLU, cross-entropy loss and Adam, trained on a free Colab or Kaggle GPU. Track training and validation loss and accuracy for every epoch. Done when:
- Test accuracy is at least 97% on MNIST (or 85% on Fashion-MNIST).
- Training and validation loss and accuracy curves are plotted, with 2 lines on whether the model overfits.
- One small experiment compares two settings (for example SGD vs Adam, or with and without dropout) in a table.
- The weights are saved with `torch.save` and loaded again for one prediction, and the notebook is pushed to GitHub.

**Interview questions**
1. **Why do neural networks need activation functions?** Without a non-linear activation, any stack of layers is still just one linear function, so the network can only learn straight-line patterns. Non-linear functions such as ReLU let it learn complex shapes.
2. **What is the difference between sigmoid, tanh, ReLU and softmax?** Sigmoid squashes values to between 0 and 1 and tanh to between minus 1 and 1, and both can cause vanishing gradients. ReLU outputs max(0, x), is fast and is the default for hidden layers, while softmax turns the last layer's scores into class probabilities that add up to 1.
3. **How does backpropagation work, in simple words?** After the forward pass computes the loss, backpropagation uses the chain rule to go backwards through the network and find how much each weight added to the error, which is its gradient. The optimiser then nudges every weight in the direction that lowers the loss.
4. **What is the difference between an epoch, a batch and an iteration?** A batch is a small group of examples processed together, an iteration is one weight update on one batch, and an epoch is one full pass over the training data. With 1,000 examples and a batch size of 100, one epoch has 10 iterations.
5. **What is the vanishing gradient problem?** In deep networks, gradients can become tiny as they are multiplied backwards through many layers, especially with sigmoid or tanh, so the early layers barely learn. ReLU, good weight initialisation, batch normalisation and residual connections help.
6. **What is the difference between SGD and Adam?** SGD updates each weight using its gradient times one fixed learning rate. Adam keeps running averages of past gradients and of their squares to give each weight its own adaptive step size, so it usually converges faster with less tuning.
7. **Why do we call `optimizer.zero_grad()` in a PyTorch training loop?** By default PyTorch adds new gradients to the ones already stored. If we do not reset them before each `backward()`, gradients from earlier batches pile up and the updates are wrong.
8. **How would you tell if your neural network is overfitting, and what would you do?** If training loss keeps falling while validation loss starts rising, the model is overfitting. Add more data or data augmentation, use dropout or weight decay, make the network smaller, or stop early when validation loss stops improving.

## Week 8: Computer vision

**Goal:** Understand how CNNs work on images and build an accurate image classifier with a pretrained model, transfer learning and data augmentation.

**Topics**
- Images as tensors: height, width and colour channels; normalisation
- Convolution, filters (kernels) and feature maps
- Stride, padding and output size; max pooling and average pooling
- CNN architecture: convolution, ReLU and pooling blocks followed by fully connected layers; LeNet, VGG and the skip connections of ResNet
- Fighting overfitting in vision: data augmentation with `torchvision.transforms`, dropout and batch normalisation
- Transfer learning with `torchvision.models`: feature extraction vs fine-tuning
- Evaluating an image classifier: confusion matrix, per-class accuracy and looking at wrong predictions

**Learn first (free)**
- [Neural Networks Part 8: Image Classification with Convolutional Neural Networks (CNNs)](https://www.youtube.com/watch?v=HGwBXDKFk9I) (YouTube, StatQuest): the whole video, for the main idea of filters, pooling and how a CNN makes a prediction (about 15 minutes).
- [Convolutional Neural Networks (CNNs / ConvNets)](https://cs231n.github.io/convolutional-networks/) (Course notes, Stanford CS231n): read "Architecture Overview" and "ConvNet Layers" (convolutional, pooling and fully connected layers), then skim "Case Studies" (about 1.5 hours).
- [Transfer Learning for Computer Vision Tutorial](https://docs.pytorch.org/tutorials/beginner/transfer_learning_tutorial.html) (Docs, PyTorch): run the whole tutorial in Colab, both "Finetuning the ConvNet" and "ConvNet as fixed feature extractor" (about 1.5 hours).
- [100 Days of Deep Learning](https://www.youtube.com/playlist?list=PLKnIA16_RmvYuZauWaPlRTC54KxSNLtNn) (Hindi, YouTube, CampusX): Hindi option; videos 40 (CNN intuition), 42 (convolution operation), 43 (padding and strides), 44 (pooling), 50 (data augmentation) and 53 (transfer learning), then videos 11 and 12 of the week 7 PyTorch playlist for the same ideas in PyTorch code (about 2 hours 50 minutes, plus 1.5 hours of code videos).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Convolution and filters: apply an edge-detection filter to a photo with NumPy and show the feature map | Leader |
| Tue | Stride, padding and pooling: work out output sizes on the board, then check them with `nn.Conv2d` and `nn.MaxPool2d` in Colab | Sub-leader 1 |
| Wed | Build a small CNN: train it on CIFAR-10 for a few epochs on a free GPU and compare it with last week's dense network | Sub-leader 2 |
| Thu | Transfer learning and augmentation: fine-tune a pretrained ResNet-18 on a small 3-class image dataset with random flips and crops | Sub-leader 2 |
| Fri | Review and interview drill: CNN vs dense network, stride and padding, output size, pooling, transfer learning, dropout and batch norm | Leader |

**Hands-on task**
Build an image classifier with transfer learning on a small dataset you choose (3 to 5 classes, for example Indian food dishes, plant leaf diseases or traffic signs from Kaggle) by fine-tuning a pretrained ResNet-18 or similar model in PyTorch with data augmentation. This can become capstone option B in week 11. Done when:
- Validation accuracy is at least 85%, and a baseline (a small CNN or a frozen backbone) is shown for comparison.
- A confusion matrix and a grid of 8 wrongly predicted images are shown, with 2 lines on why the model got them wrong.
- The weights are saved, and a `predict(image_path)` function returns the class and its probability.
- The notebook and a README with the dataset link and a results table are pushed to GitHub.

**Interview questions**
1. **Why are CNNs better than fully connected networks for images?** A convolution layer slides the same small filter over the whole image, so it needs far fewer weights and finds a pattern such as an edge wherever it appears. It also keeps the image's spatial structure, building up from edges to shapes to objects in deeper layers.
2. **What are stride and padding?** Stride is how many pixels the filter moves each step; a stride of 2 roughly halves the output size. Padding adds a border, usually of zeros, around the input so the filter can cover the edges and the output size can stay the same.
3. **How do you calculate the output size of a convolution layer?** Output size = (input size minus filter size plus 2 times padding) divided by stride, plus 1. For a 32 by 32 input, a 3 by 3 filter, padding 1 and stride 1, the output is 32 by 32.
4. **What does a pooling layer do?** Pooling shrinks a feature map by summarising small regions, for example keeping the largest value in each 2 by 2 block (max pooling). It reduces computation, makes the network less sensitive to small shifts and has no weights to learn.
5. **How would you build a good image classifier with only a few hundred labelled images?** Use transfer learning: start from a model pretrained on ImageNet, such as ResNet-18, replace the last layer, train that layer first and then fine-tune deeper layers with a small learning rate. Add data augmentation, keep a stratified validation set and check the confusion matrix for weak classes.
6. **What is data augmentation?** It creates extra training examples with random changes that keep the label, such as flips, crops, rotations and colour shifts. It reduces overfitting and helps the model handle real-world variety, and it is applied only to the training data.
7. **What is the difference between dropout and batch normalisation?** Dropout randomly switches off some neurons during training so the network cannot depend on any single one, which reduces overfitting. Batch normalisation normalises a layer's outputs over each mini-batch, which makes training faster and more stable, and both behave differently in training and evaluation mode.
8. **What is the key idea of ResNet?** ResNet adds skip, or residual, connections that add a block's input to its output, so each block only learns a correction. Gradients can then flow through very deep networks, such as 50 or 152 layers, without vanishing.

## Week 9: NLP and transformers

**Goal:** Turn text into numbers, understand attention and transformers, and fine-tune a small pretrained transformer for text classification with Hugging Face.

**Topics**
- Text preprocessing: lowercasing, tokenisation, stop words, stemming and lemmatisation
- Bag of words, n-grams and TF-IDF with scikit-learn; a TF-IDF plus logistic regression baseline
- Word embeddings: the word2vec idea, similar words and cosine similarity
- The idea of RNNs and LSTMs for sequences, and why they struggle with long text
- Attention and self-attention; the transformer with its encoder, decoder and positional encoding
- BERT (encoder) vs GPT (decoder); subword tokenisers
- Hugging Face Transformers: `pipeline`, `AutoTokenizer`, `AutoModelForSequenceClassification` and the Hub
- Fine-tuning a small model such as DistilBERT with the `Trainer` API, and evaluating it

**Learn first (free)**
- [Feature extraction](https://scikit-learn.org/stable/modules/feature_extraction.html) (Docs, scikit-learn): in the "Text feature extraction" part, read from "The Bag of Words representation" to "Tf–idf term weighting", plus "Limitations of the Bag of Words representation" (about 45 minutes).
- [Machine Learning](https://www.youtube.com/playlist?list=PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF) (YouTube, StatQuest): videos 89 (Word Embedding and Word2Vec), 87 (Recurrent Neural Networks), 88 (Long Short-Term Memory), 91 (Attention for Neural Networks) and 92 (Transformer Neural Networks) (about 1 hour 45 minutes).
- [LLM Course](https://huggingface.co/learn/llm-course/chapter1/1) (Hugging Face): chapters 1 and 2 in full (transformer models and using Transformers), then chapter 3, sections 1 to 3 (processing the data and fine-tuning with the `Trainer` API), running the notebooks in Colab (about 3 hours).
- [100 Days of Deep Learning](https://www.youtube.com/playlist?list=PLKnIA16_RmvYuZauWaPlRTC54KxSNLtNn) (Hindi, YouTube, CampusX): Hindi option for the StatQuest videos; videos 55 (why RNNs are needed), 61 (LSTM part 1), 71 (introduction to transformers) and 72 (what is self attention) (about 2 hours 35 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Text to numbers: clean 20 product reviews, build bag-of-words and TF-IDF matrices with scikit-learn and show the vocabulary | Leader |
| Tue | Baseline and embeddings: train TF-IDF plus logistic regression for review sentiment, then find similar words with pretrained word vectors | Sub-leader 1 |
| Wed | Attention and transformers: walk through self-attention for one sentence on the board, then compare BERT and GPT | Sub-leader 2 |
| Thu | Hugging Face in practice: run a sentiment `pipeline` and a zero-shot classifier, then start fine-tuning DistilBERT on a small review dataset | Sub-leader 1 |
| Fri | Review and interview drill: TF-IDF, word2vec vs BERT embeddings, RNN vs transformer, self-attention, BERT vs GPT, fine-tuning | Leader |

**Hands-on task**
Build a sentiment classifier for movie or product reviews (for example the IMDb dataset on the Hugging Face Hub): first a TF-IDF plus logistic regression baseline, then fine-tune DistilBERT or a similar small model with the `Trainer` API on a free GPU, and compare the two. Push the fine-tuned model to your Hugging Face account. Done when:
- Both models are scored on the same test set, with accuracy and F1 in one table.
- The fine-tuned model beats the baseline, or the notebook explains why it did not.
- The model is on the Hugging Face Hub with a short model card (data, metric and limits) and works with `pipeline()`.
- Five wrong predictions are shown and discussed, and the notebook is pushed to GitHub.

**Interview questions**
1. **What is TF-IDF?** TF-IDF scores a word in a document by how often it appears there (term frequency) multiplied by how rare it is across all documents (inverse document frequency). Common words such as "the" get low scores, and words that are distinctive for a document get high scores.
2. **What is the difference between bag of words and word embeddings?** Bag of words turns a document into word counts in a large sparse vector and knows nothing about meaning, so "good" and "great" are unrelated. Embeddings are dense learned vectors in which words with similar meanings sit close together.
3. **What is the difference between stemming and lemmatisation?** Stemming cuts word endings with simple rules, so "studies" may become "studi". Lemmatisation uses a dictionary and grammar to return the real base word, "study", so it is slower but more accurate.
4. **Why did transformers replace RNNs and LSTMs for most NLP tasks?** RNNs read text one token at a time, so they train slowly and forget information over long distances. Transformers use self-attention to look at all tokens at once, which captures long-range links and trains in parallel on GPUs.
5. **What is self-attention?** For each token, self-attention compares its query vector with the key vectors of all tokens to get attention weights, then takes a weighted sum of their value vectors. This lets every token's representation use its context, for example linking "it" to the right noun.
6. **What is the difference between BERT and GPT?** BERT is an encoder-only transformer that reads text in both directions and is trained by predicting masked words, so it suits understanding tasks such as classification and search. GPT is a decoder-only transformer that predicts the next token from left to right, so it suits generating text.
7. **Why do transformers need positional encoding?** Self-attention on its own treats the input as an unordered set of tokens. Positional encodings add each token's position so the model knows the word order.
8. **How would you build a sentiment classifier for customer reviews with little labelled data?** Start with a quick TF-IDF plus logistic regression baseline, then fine-tune a small pretrained model such as DistilBERT, which needs far less data because it already knows the language. Check precision, recall and F1 for each class, study the errors and label more examples where the model is weak.

## Week 10: Generative AI, LLM apps and deployment

**Goal:** Understand how LLMs work at a high level, build a retrieval-augmented generation (RAG) app with open models, and put a demo online on a free tier.

**Topics**
- How LLMs work: tokens, next-token prediction, pretraining, instruction tuning and RLHF; the context window
- Prompting: clear instructions, examples (few-shot), step-by-step reasoning and structured output such as JSON
- Embeddings and vector search: sentence embeddings, cosine similarity, and FAISS or Chroma as the vector store
- RAG: load documents, split them into chunks, embed them, retrieve the top matches and answer from them with sources
- The idea of fine-tuning and LoRA (training small adapter matrices instead of all the weights), and when RAG is the better choice
- Evaluating LLM apps: a fixed set of test questions, checking answers against sources, hallucination; responsible AI (bias, privacy, no personal data in prompts or logs)
- Serving a model with a Gradio interface or a FastAPI endpoint
- Deploying free on Hugging Face Spaces (Gradio on ZeroGPU, with `@spaces.GPU` on the function that needs a GPU); MLOps basics: `requirements.txt`, versioning code, data and models, and logging

**Learn first (free)**
- [Intro to Large Language Models](https://www.youtube.com/watch?v=zjkBMFhNj_g) (YouTube, Andrej Karpathy): the whole 1-hour talk on how LLMs are trained and fine-tuned, where they are heading and their security risks (about 1 hour).
- [Semantic search with FAISS](https://huggingface.co/learn/llm-course/chapter5/6) (Hugging Face LLM Course): read and run the whole section to see embeddings and vector search in code (about 1 hour).
- [Introduction to Gradio](https://huggingface.co/learn/llm-course/chapter9/1) (Hugging Face LLM Course): chapter 9, sections 1 to 4, from the introduction to "Sharing demos with others", which covers share links and hosting on Spaces (about 1.5 hours).
- [Generative AI using LangChain](https://www.youtube.com/playlist?list=PLKnIA16_RmvaTbihpo4MtzVm4XOQa0ER0) (Hindi, YouTube, CampusX): Hindi option for RAG; the 14th, 16th and 17th videos in the playlist (Vector Stores in LangChain, Retrieval Augmented Generation, and YouTube Chatbot using LangChain) (about 2 hours 35 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | How LLMs work and prompting: show next-token prediction with a small open model in a Hugging Face `pipeline`, then improve a weak prompt step by step | Leader |
| Tue | Embeddings and vector search: embed 50 FAQ sentences with `sentence-transformers`, index them in FAISS and search by meaning | Sub-leader 1 |
| Wed | RAG end to end: answer questions from a college handbook PDF by retrieving chunks and passing them to a small instruct model, with sources shown | Sub-leader 2 |
| Thu | Gradio, FastAPI and Spaces: wrap the RAG function in a Gradio app, show the same function as a FastAPI endpoint, and deploy the Gradio app to a Space | Sub-leader 2 |
| Fri | Review and interview drill: how LLMs are trained, RAG vs fine-tuning, LoRA, embeddings, hallucination, evaluating an LLM app | Leader |

**Hands-on task**
Build a "chat with your PDFs" RAG app: load 2 or 3 PDFs (for example your college syllabus or a public government scheme document), chunk and embed them with a `sentence-transformers` model, retrieve with FAISS or Chroma, and answer with a small open model, showing the source of each answer. Add a Gradio interface, push the code to GitHub and deploy it on Hugging Face Spaces; this can become capstone option A in week 11. Done when:
- The app answers at least 8 of 10 test questions correctly from the documents and says it does not know when the answer is not in them.
- Every answer shows the source text or page it came from.
- The app runs on a public Hugging Face Space, or, if your account cannot host one yet, in Colab with a Gradio share link and a short screen recording linked in the README.
- No API keys or tokens are in the code or the repository; they live in the Space's secrets or in environment variables.

**Interview questions**
1. **How is a large language model trained, in simple terms?** First it is pretrained on a huge amount of text to predict the next token, which teaches it language and facts. Then it is fine-tuned on instruction and chat examples and often aligned with human feedback (RLHF or similar methods), so it follows instructions helpfully.
2. **What is RAG and why is it used?** Retrieval-augmented generation finds the most relevant chunks of your own documents with embeddings and vector search and puts them into the prompt, so the LLM answers from them. It gives current, organisation-specific answers with sources and reduces hallucination without retraining the model.
3. **When would you use RAG and when would you fine-tune?** Use RAG when the model needs facts from documents that change often or must be cited. Fine-tune when you need a new behaviour, style, output format or narrow skill that prompting cannot achieve, and combine the two when you need both.
4. **What is LoRA?** LoRA (low-rank adaptation) freezes the original model weights and trains small low-rank matrices added to some layers. It needs far less GPU memory and storage than full fine-tuning, so large models can be adapted on a single GPU.
5. **What are embeddings, and how do you measure similarity between them?** Embeddings are dense vectors that capture the meaning of text, images or other data, so similar items have nearby vectors. Similarity is usually measured with cosine similarity or the dot product, and a vector index such as FAISS finds the nearest vectors quickly.
6. **What is hallucination, and how can you reduce it?** Hallucination is when an LLM gives a fluent answer that is false or made up. Reduce it with good retrieval (RAG), instructions to answer only from the given context and to say "I don't know", a lower temperature, citing sources, and regular tests on a fixed question set.
7. **What is a context window, and why does chunk size matter in RAG?** The context window is the maximum number of tokens the model can handle at once, prompt and answer included. Chunks that are too big waste the window and add noise, and chunks that are too small lose meaning, so we test a few sizes with some overlap.
8. **How would you deploy a model as a web app and keep it maintainable?** Wrap the prediction function in a Gradio app or a FastAPI endpoint, pin library versions in `requirements.txt`, and track code in Git and models on the Hugging Face Hub. Deploy to a host such as Hugging Face Spaces, keep secrets in environment variables, and log errors and response times.

## Week 11: Capstone project and resume

**Goal:** Finish, deploy and document one portfolio-quality capstone project, and write a one-page resume that presents it well.

**Topics**
- Choosing the capstone: option A is a RAG question-answering app over documents (from week 10), option B is an image classifier with a web demo (from week 8), or another idea of the same size agreed with your leader
- Project structure: `app.py`, `requirements.txt`, a `src` folder, experiment notebooks and a `.gitignore`
- Error analysis and one round of improvement, with numbers before and after
- Deployment on a free Hugging Face Space with Gradio, plus a demo GIF or short video
- A README that sells the project: problem, demo link, approach, results table, how to run it, limits and next steps
- Model card, data credits and the licences of the data and model
- A one-page, ATS-friendly fresher resume: skills, 2 or 3 projects with numbers, and links to GitHub, Hugging Face, Kaggle and LinkedIn
- Project bullet points that start with an action verb and show a measurable result

**Learn first (free)**
- [Spaces ZeroGPU: Dynamic GPU Allocation for Spaces](https://huggingface.co/docs/hub/spaces-zerogpu) (Docs, Hugging Face): read "Using and hosting ZeroGPU Spaces", "Getting started with ZeroGPU" and "Usage Tiers" so you know the current free limits before you deploy (about 20 minutes).
- [About the repository README file](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) (Docs, GitHub): read the whole page, then study the READMEs of two popular ML repositories (about 20 minutes).
- [Practical guide to writing FAANG-ready software engineer resumes](https://www.techinterviewhandbook.org/resume/) (Tech Interview Handbook): read the whole guide on ATS-friendly templates, content, keywords and testing your resume (about 45 minutes).
- [How To Write Data Science Project Description In Resumes](https://www.youtube.com/watch?v=qV72ZATVzDQ) (YouTube, Krish Naik): watch the whole video, then rewrite your project bullets (about 10 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Capstone kick-off: help each student pick option A or B, and show a well-structured capstone repository and README in the browser | Leader |
| Tue | From notebook to app: turn a notebook into `app.py` and `requirements.txt` and deploy it to a Hugging Face Space live | Sub-leader 1 |
| Wed | Results and error analysis: build a results table and a confusion matrix or test-question report, and record a 30-second demo GIF | Sub-leader 2 |
| Thu | Resume clinic: rewrite 3 weak project bullets into strong ones with numbers, and paste the resume into a plain-text editor to check that it reads cleanly for ATS | Sub-leader 1 |
| Fri | Review and interview drill: a 2-minute project walkthrough by each student, followed by questions on their choices, results and resume | Leader |

**Hands-on task**
Finish your capstone (option A, a RAG question-answering app over documents, or option B, an image classifier with a web demo), deploy it and document it. Then write a one-page resume with the capstone as the first project and get it reviewed by two classmates. Done when:
- The demo runs at a public Hugging Face Space link, and the GitHub repository has `app.py`, `requirements.txt`, the training or indexing notebook and a `.gitignore`.
- The README has the problem, demo link, a GIF or screenshot, the approach, a results table with real numbers, how to run it and its limits.
- The resume is one page, saved as a PDF, links to GitHub, the live demo and LinkedIn, and every project bullet has an action verb and a number.
- You can explain the project in 2 minutes without notes.

**Interview questions**
1. **Can you walk me through your capstone project?** Answer in about 2 minutes in this order: the problem and who it helps, the data, your approach and why you chose it, the result in numbers, one challenge you solved, and what you would do next. Finish by offering to show the live demo.
2. **Why did you choose this model or approach over others?** Name the alternatives you tried or considered, such as TF-IDF vs a fine-tuned transformer or a small CNN vs transfer learning, and compare them with your numbers. Add practical reasons such as data size, speed and the cost of running on a free tier.
3. **How did you evaluate your model, and why that metric?** Describe the test set or test questions, the metric and the score, and why the metric fits the problem, for example recall when a missed case is costly. Make clear that the test data was kept separate from training and tuning.
4. **What was the biggest challenge in your project and how did you solve it?** Pick one real technical problem, such as overfitting, poor retrieval or slow responses, and say what you tried, what worked and which number improved. Interviewers want to see how you debug, not a perfect project.
5. **What are the limitations of your project?** Be honest: a small or biased dataset, a small test set, a small model, or a free-tier demo that is slow or sleeps. Then say how you would fix each one with more time or resources.
6. **How did you deploy it?** Explain that the code is wrapped in a Gradio app with pinned versions in `requirements.txt`, pushed from a Git repository to a Hugging Face Space, with secrets kept in the Space settings. Mention what you did to keep it fast, such as loading the model once at start-up or using a smaller model.
7. **If you had to scale this to 10,000 users a day, what would you change?** Serve the model behind an API such as FastAPI on a host that can scale, use a managed vector database for RAG, cache frequent answers and batch requests. Add monitoring, logging and an evaluation set so that quality drops are caught after every change.
8. **Which of the skills on your resume are you strongest in, and what have you built with it?** Answer honestly and tie the skill to a project, for example "I used scikit-learn pipelines and `GridSearchCV` in my churn project". List only skills you can answer follow-up questions on.

## Week 12: Mock interviews and revision

**Goal:** Revise the whole roadmap, practise answering out loud under time pressure, and be ready for the technical, project and HR rounds.

**Topics**
- How fresher AI/ML hiring often works in India: an online test (aptitude, Python and ML multiple-choice questions), one or two technical interviews, a project discussion and an HR round
- Revision of weeks 1 to 6: Python, pandas, statistics, the ML workflow, metrics, bias and variance, tree models
- Revision of weeks 7 to 10: neural networks, CNNs, transformers, LLMs and RAG
- Live coding warm-ups: pandas questions and simple Python problems in 15 minutes each
- HR and behavioural answers with the STAR method (situation, task, action, result)
- Mock interviews: leaders practise with TEN's AI Interviewer, and students interview each other in pairs using this roadmap's question bank
- Final checks of GitHub, Hugging Face, Kaggle, LinkedIn and the resume

**Learn first (free)**
- [Behavioral interviews for Software Engineers: How to prepare](https://www.techinterviewhandbook.org/behavioral-interview/) (Tech Interview Handbook): read the whole page and prepare 5 STAR stories from your projects, internship and college life (about 45 minutes).
- [Introduction to Machine Learning Interviews Book](https://huyenchip.com/ml-interviews-book/) (Book, Chip Huyen): in Part II, answer out loud every question marked as easy (E) in chapter 7 (Machine learning workflows) and in chapter 8, section 8.1 (Classical machine learning) (about 3 hours).
- [Machine Learning Glossary](https://developers.google.com/machine-learning/glossary) (Google for Developers): look up every term you could not explain in a mock interview and write your own one-line definition (about 1 hour across the week).
- [100 Days of Machine Learning](https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH) (Hindi, YouTube, CampusX): Hindi revision; rewatch only the videos for topics you got wrong in mock interviews, for example 76 to 78 for classification metrics or 62 for bias and variance (about 1 to 2 hours, as needed).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | How hiring works and ML revision: run a 20-question rapid-fire quiz on weeks 1 to 6 and explain the 5 most-missed answers | Leader |
| Tue | Deep learning and LLM revision: a rapid-fire quiz on weeks 7 to 10, then draw the CNN, transformer and RAG pipelines from memory | Sub-leader 1 |
| Wed | Coding round practice: solve 3 pandas questions and 2 Python problems live, 15 minutes each, thinking out loud | Sub-leader 2 |
| Thu | HR round practice: model answers for tell me about yourself, strengths and weaknesses and one STAR story, then students practise in pairs | Sub-leader 2 |
| Fri | Review and interview drill: full mock interviews in pairs (15 minutes technical, 5 minutes project, 5 minutes HR) with written feedback | Leader |

**Hands-on task**
Do at least 3 full mock interviews this week: leaders practise with TEN's AI Interviewer, and students interview each other in pairs using the interview questions from weeks 1 to 12, switching roles each time. Turn what you learn into a revision file in your `ai-roadmap` repository with the questions you answered worst and your improved answers. Done when:
- You have done 3 mock interviews (leaders: at least 1 with TEN's AI Interviewer) and noted the feedback from each.
- The revision file has at least 15 improved answers covering every week, and it is pushed to GitHub.
- You can answer 10 random questions from this roadmap's question bank in under 2 minutes each, and your "tell me about yourself" takes under 90 seconds and mentions your capstone.
- Every item in the fresher interview checklist below is ticked.

**Interview questions**
1. **Can you tell me about yourself?** Keep it to 60 to 90 seconds: your degree, college and year, what you have learned and built in AI/ML, your best project with one result in numbers, and why you want this role. Do not read out your whole resume or share unrelated personal details.
2. **Why do you want to work in AI/ML, and why this company?** Link a real interest, such as a project you enjoyed building, to what the company does, which you must research before the interview. Show that you want to learn and solve their problems, not just that AI is popular.
3. **What are your strengths and weaknesses?** Give one or two strengths with proof, for example "I learn fast: I went from basic Python to a deployed RAG app in 12 weeks". For a weakness, choose a real but non-critical one and say what you are doing about it, for example "I used to over-polish code, so now I time-box my tasks".
4. **Can you tell me about a problem you solved or a time you failed?** Use the STAR method: situation, task, action and result, with a number if possible. A good story is when your capstone model was not working, how you found the cause and how much it improved.
5. **Can you describe a time you worked in a team or handled a disagreement?** Use a STAR story from your internship or a college project: what the disagreement was, how you listened and used data or a quick test to decide, and how it ended. Show respect for others and keep the focus on the shared goal.
6. **Where do you see yourself in 3 to 5 years?** Say you want to grow into a strong ML engineer who owns models end to end, from data to deployment, and keeps learning new methods. Keep the answer linked to this role.
7. **Mixed revision: what is overfitting, and how can you prevent it?** Overfitting is when a model learns the training data, noise included, so closely that it does badly on new data. Prevent it with more data or augmentation, regularisation such as L1, L2 or dropout, simpler models, cross-validation and early stopping.
8. **Mixed revision: what is the difference between a CNN, an RNN and a transformer?** A CNN slides filters over grid data such as images to find local patterns. An RNN reads a sequence one step at a time with a hidden state, while a transformer uses self-attention to look at all positions at once, which makes it the standard for text and LLMs.

## Fresher interview checklist
- [ ] I can write Python with functions, classes, list comprehensions and NumPy without looking up the basics.
- [ ] I can clean and explore a new dataset in pandas and explain 5 insights with charts.
- [ ] I can explain mean, median, standard deviation, conditional probability, Bayes' theorem and gradient descent in simple words.
- [ ] I can explain the ML workflow, the train, validation and test split, cross-validation and data leakage.
- [ ] I can pick and explain the right metric: MAE, RMSE, R2, precision, recall, F1 or ROC-AUC.
- [ ] I can explain bias vs variance, regularisation, decision trees, random forests and boosting.
- [ ] I can write a PyTorch training loop and explain backpropagation, activation functions and optimisers.
- [ ] I can explain CNNs, transfer learning, transformers, self-attention, BERT vs GPT, embeddings and RAG.
- [ ] My GitHub has at least 4 clean project notebooks from this roadmap, each with a README.
- [ ] My capstone is deployed at a public demo link, and its README has a results table and its limits.
- [ ] My Hugging Face profile shows my fine-tuned model or Space, and my Kaggle profile has at least one public notebook.
- [ ] My resume is one page, ATS-friendly and saved as a PDF, with project bullets that have numbers and links.
- [ ] My LinkedIn profile matches my resume and links to my GitHub and demo.
- [ ] I can explain my capstone in 2 minutes and answer why I chose that approach and what its limits are.
- [ ] I have done at least 3 mock interviews and fixed my 5 weakest answers.

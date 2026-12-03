// The 8 skill templates per domain that "Your Domain Tasks" are built from
// (utils/autoTaskCurriculum.js), and which domains are tech and which are
// business. Moved out of server.js's start-up seeding, so a task can be built
// for any day when it is needed.

const DOMAINS_TECH = [
  "DevOps with AWS", "Python Development", "Java Development",
  "Web Development", "MERN Stack", "MERN Stack Development", "Artificial Intelligence",
  "Data Science", "Cyber Security", "Software Engineering",
  "Flutter Development"
];
const DOMAINS_BUSINESS = [
  "Business Development", "Human Resources", "HR Management",
  "Space Intern", "Space Research", "Venture Capital", "Finance", "HR",
  "Business Analyst", "Vibe Coding"
];

const DOMAIN_TEMPLATES = {
  "DevOps with AWS": [
    { t1: "AWS Console & CLI Setup", d1: "Install and configure AWS CLI. Set up IAM users and define programmatic access keys." },
    { t1: "Virtual Private Cloud Config", d1: "Build custom VPC with public/private subnets, Internet Gateways, and Route tables." },
    { t1: "EC2 & Security Groups", d1: "Provision an EC2 instance with custom security group rules and SSH key pair keys." },
    { t1: "Dockerize an Application", d1: "Create a Dockerfile, build an image, and deploy a container to local or ECS environment." },
    { t1: "CI/CD Setup with GitHub Actions", d1: "Design a pipeline to auto-test and build your Docker images on code push." },
    { t1: "Infrastructure as Code", d1: "Create Terraform configurations to provision an S3 bucket and DynamoDB table safely." },
    { t1: "Kubernetes Basics (EKS)", d1: "Deploy a multi-pod application on Kubernetes/EKS using deployment and service manifests." },
    { t1: "Monitoring CloudWatch Logs", d1: "Set up CloudWatch alarms, custom metric dashboards, and CPU threshold-based logs." }
  ],
  "Python Development": [
    { t1: "Python Env & Git Hub Setup", d1: "Set up pyenv/venv, write initial script, handle requirements.txt, and link to GitHub." },
    { t1: "Data Structure Filtering", d1: "Parse complex JSON/CSV data files, transform records, and write summary audits to disk." },
    { t1: "OOP Library Management System", d1: "Design an elegant OOP class hierarchy representing library inventory or asset management." },
    { t1: "API Engine with Flask REST", d1: "Build a light RESTful API server with Flask offering GET, POST with raw json payloads." },
    { t1: "Asynchronous IO with asyncio", d1: "Implement non-blocking async IO file downloaders fetching API resources concurrently." },
    { t1: "ORM Integration SQLAlchemy", d1: "Configure SQLAlchemy ORM, run database migrations, and handle relationships." },
    { t1: "Unit Testing Suites pytest", d1: "Write pytest suites covering edge cases. Achieve > 85% coverage and generate reports." },
    { t1: "Pandas Exploratory Analysis", d1: "Perform exploratory data analysis on a messy dataset, clean null values, and group analytics indicators." }
  ],
  "Java Development": [
    { t1: "JDK Tooling Setup", d1: "Configure Maven/Gradle project in IntelliJ, run simple main entry point, and setup Git tracking." },
    { t1: "OOP Business Hierarchy", d1: "Demonstrate inheritance, encapsulation, polymorphism, and interfaces with a business logic model." },
    { t1: "Collections Framework API", d1: "Implement custom generic repositories of data utilizing Map, Set, and sorted List implementations." },
    { t1: "Spring Boot Web REST API", d1: "Build a Spring Boot Web API controller featuring query parameters, request validation, and proper CORS." },
    { t1: "JPA Hibernate SQL Connect", d1: "Establish hibernate entities, repository interfaces, and custom JPQL queries for relational databases." },
    { t1: "Global Error Handlers", d1: "Implement global custom exception handler with @ControllerAdvice using Logback or SLF4J." },
    { t1: "JUnit Test Suites Mockito", d1: "Write comprehensive unit tests mocking DB responses with Mockito to guarantee service layer safety." },
    { t1: "Spring Security Auth JWT", d1: "Secure API endpoints using JSON Web Tokens (JWT) and configure roles-based middleware controls." }
  ],
  "Web Development": [
    { t1: "Semantic Layouts & Styling", d1: "Design a responsive landing page layout utilizing clean Flexbox, Grid, and proper typography." },
    { t1: "Interactivity with Vanilla JS", d1: "Build an interactive dynamic dashboard component with zero libraries, filtering data in real-time." },
    { t1: "Asynchronous Fetch Operations", d1: "Consume external public APIs like Weather API or Rick and Morty API to render card lists." },
    { t1: "Aesthetic CSS Micro-effects", d1: "Add subtle loading transitions, custom toast animation panels, and modular micro-interactions." },
    { t1: "Vite Configuration Environments", d1: "Set up compile configurations, absolute imports, build optimization, and assets processing." },
    { t1: "Mobile Breakpoint Layouts", d1: "Enforce mobile-first CSS breakpoint adjustments and touch gesture hover adaptations." },
    { t1: "State Persistence Local Storage", d1: "Keep track of filters, bookmarks, and inputs using localStorage/sessionStorage APIs." },
    { t1: "Web Accessibility a11y Audit", d1: "Implement aria-labels, keyboard-navigable tabs, contrast guidelines, and run Lighthouse checks." }
  ],
  "MERN Stack": [
    { t1: "MERN Concurrently Setup", d1: "Create sibling client/ and server/ projects, configure concurrently, and wire baseline environmental proxies." },
    { t1: "Express Routers & Payload Check", d1: "Craft Express.js core routes, validation middleware, and global server-side error handlers." },
    { t1: "Mongoose Models Creation", d1: "Establish structured collections, validation, and virtuals in Mongoose data models." },
    { t1: "React Functional Components", d1: "Draft a modular UI passing state down through functional components with Tailwind styling." },
    { t1: "JWT Cookie Logins Flow", d1: "Store user session state in React Context and protect Express API routes via JWT cookie headers." },
    { t1: "Axios Client Sync Hook", d1: "Connect frontend hooks (useEffect/Axios) to proxy calls, handling clean loaders and errors." },
    { t1: "MERN Relational CRM CRUD", d1: "Combine React state and Express/Mongo queries to represent a complete relational real-time listing." },
    { t1: "Dockerized Node Production", d1: "Deploy web client and server to platforms with proper environment variables mapping." }
  ],
  "MERN Stack Development": [
    { t1: "Full MERN Project Init", d1: "Create sibling client/ and server/ projects, configure concurrently, and wire baseline environmental proxies." },
    { t1: "Express Server Architecture", d1: "Craft Express.js core routes, validation middleware, and global server-side error handlers." },
    { t1: "Schemas Design Mongoose", d1: "Establish structured collections, validation, and virtuals in Mongoose data models." },
    { t1: "React Dashboard Modular Views", d1: "Draft a modular UI passing state down through functional components with Tailwind styling." },
    { t1: "JWT Auth Middleware Guard", d1: "Store user session state in React Context and protect Express API routes via JWT cookie headers." },
    { t1: "Context State & Hook Sync", d1: "Connect frontend hooks (useEffect/Axios) to proxy calls, handling clean loaders and errors." },
    { t1: "Interactive REST CRM Model", d1: "Combine React state and Express/Mongo queries to represent a complete relational real-time listing." },
    { t1: "Production Bundler Optimize", d1: "Deploy web client and server to platforms with proper environment variables mapping." }
  ],
  "Artificial Intelligence": [
    { t1: "Conda & Jupyter Notebook setup", d1: "Install Conda, create fresh virtual environments, and boot Jupyter Lab for data pipelines." },
    { t1: "NumPy Vector Calculations", d1: "Perform linear algebra transformations, dot products, and multi-dimensional array operations." },
    { t1: "Pandas Data Pre-processing", d1: "Pre-process training tabular data, clean outliers, encode categorical features, and split datasets." },
    { t1: "Exploratory Data Visualizations", d1: "Plot visual correlations, feature heatmaps, distribution curves, and save charts." },
    { t1: "Scikit-Learn Regression", d1: "Train a simple linear regression model to predict housing prices and measure MSE metrics." },
    { t1: "Classification Sentiments", d1: "Implement support vector machines (SVM) or decision trees to classify text sentiments." },
    { t1: "PyTorch Multilayer Perceptron", d1: "Design a light multilayer perceptron (MLP) for digit classification using MNIST dataset." },
    { t1: "Transformers Pipeline Usage", d1: "Integrate a local transformer or HuggingFace hub pipeline to execute sequence generation." }
  ],
  "Data Science": [
    { t1: "DS Tooling Environment Setup", d1: "Establish environment containing pandas, numpy, scipy, and scikit-learn libraries." },
    { t1: "BeautifulSoup Web Sourcing", d1: "Write BeautifulSoup routines to pull structural tables from target public web portals." },
    { t1: "Missing Values Imputation", d1: "Examine dirty datasets, evaluate standard deviation, and execute forward/backward fill strategy." },
    { t1: "Relational Joins Queries", d1: "Write structured SQL inner and outer joins to query multi-million record test tables." },
    { t1: "Exploratory Statistics Inference", d1: "Plot scatter trends, boxplots identifying skewness, and run ANOVA verification studies." },
    { t1: "Feature Extraction Engineering", d1: "Engineer synthetic helper variables (ratios, dates, components) to improve model R-squared." },
    { t1: "Clustering Algorithms K-Means", d1: "Segment customer clusters utilizing silhouette plotting to determine the optimal group sizing." },
    { t1: "Streamlit Dashboard App", d1: "Deploy a quick Streamlit page rendering interactive charts for historical sales analysis." }
  ],
  "Cyber Security": [
    { t1: "Offensive Virtual Lab Env", d1: "Assemble secure sandboxed guest virtualization environments containing specialized offensive OS systems." },
    { t1: "Nmap Host Reconnaissance", d1: "Run scan types to map port state, detect host service versions, and identify target OS fingerprinting." },
    { t1: "OWASP Top-10 Audit Checks", d1: "Inspect sample insecure templates to locate typical injection points, XSS inputs, and IDOR flaws." },
    { t1: "Wireshark Packet Analysis", d1: "Decode PCAP streams to spot plain text auth passwords, ARP spoof indicators, and odd DNS traffic." },
    { t1: "Cryptography Checksums Verify", d1: "Verify SHA256 checksums, generate GPG signing credentials, and crack MD5 cipher text strings." },
    { t1: "Burp Intercepting Proxy Labs", d1: "Proxy local browse sessions using intercepting proxies to perform granular parameter tampering." },
    { t1: "Hardening System SSH Access", d1: "Generate SSH config rules, configure SSH key authorization, and close unrequested services." },
    { t1: "Post-Incident Forensic Briefing", d1: "Formulate exhaustive post-incident checklists outlining indicators of compromise and defense." }
  ],
  "Software Engineering": [
    { t1: "Git Branching Workflows", d1: "Master feature branches, merge conflicts, pull request reviews, and semantic version tagging." },
    { t1: "Structural Design Patterns", d1: "Demonstrate the Singleton, Factory, and Observer patterns inside a clean software component." },
    { t1: "Refactoring Nested Controllers", d1: "Refactor a bloated, nested-conditional backend router into a modular class-based system." },
    { t1: "UML Architecture Mapping", d1: "Graph class boundaries, database entity relations, and sequence event pathways." },
    { t1: "OpenAPI Spec Contracts", d1: "Draft complete Swagger/YAML representation files describing path variables and response objects." },
    { t1: "Docker-Compose Stack Orchestrate", d1: "Establish multi-container docker-compose files linking client, api, and postgres databases." },
    { t1: "TDD Red-Green Refactoring", d1: "Write failing tests first, code the bare minimum to pass, refactor, and repeat for dynamic functions." },
    { t1: "Sprint Backlogs Mapping Scrum", d1: "Structure detailed user stories, configure story points, and chart a sprint burndown path." }
  ],
  "Flutter Development": [
    { t1: "Flutter SDK Init & Emulator Run", d1: "Install Flutter toolkit, set up Android Emulator or iOS Simulator, and run launch template." },
    { t1: "Row Column Visual Compositions", d1: "Assemble nesting structures of Row, Column, Container, and Stack widgets to match Figma mocks." },
    { t1: "Stateful Widget Lifecycle setState", d1: "Manipulate dynamic component configurations safely using setState hook triggers." },
    { t1: "Named Routing Navigation", d1: "Construct push/pop transitions and define nested app bar routing structures." },
    { t1: "HTTP Service Call Integration", d1: "Utilize pub.dev HTTP packages to compile network response strings into custom Dart models." },
    { t1: "Provider Global State Listeners", d1: "Isolate state from views, configuring clean reactive listen structures." },
    { t1: "Client Storage Shared Preferences", d1: "Store lightweight profile information and login keys safely via shared_preferences." },
    { t1: "Release Gradle Bundle Compiling", d1: "Configure build gradle settings, clean project modules, and verify production app bundles." }
  ],
  "Business Development": [
    { t1: "ICP Target Sourcing Sheet", d1: "Locate 10 qualified prospective target partner profiles, documenting active needs and contact info." },
    { t1: "Cold Sequence Outbox Scripting", d1: "Draft high-converting follow-up sequence templates targeting decision-maker corporate directors." },
    { t1: "Positioning Matrices & Pitch Deck", d1: "Create structured presentation slides outlining competitive value props and delivery models." },
    { t1: "B2B Funnel Lifecycle Stages", d1: "Model sales progression funnel stages from discovery and demos to contract closure." },
    { t1: "Objections Rebuttals Playbook", d1: "Compile structured response points handling pricing, competition, and timeline blockers." },
    { t1: "SLA Deliverables Draft", d1: "Formulate baseline non-disclosure agreements, work deliverables schedules, and payment terms." },
    { t1: "Quarterly Sales Forecast Plan", d1: "Assemble target sheets detailing expected monthly transaction flow weights and conversions." },
    { t1: "Channel Partnership Marketing", d1: "Outline joint marketing programs designed to deploy third-party reseller packages." }
  ],
  "Human Resources": [
    { t1: "Sourcing Posts Job Listings", d1: "Structure highly engaging open-role job description posts optimizing for search." },
    { t1: "Interview Rubrics & Score Cards", d1: "Engineer a standardized 6-question initial interview rubric template score sheet." },
    { t1: "Onboarding Flow Schedules", d1: "Establish complete checklist processes spanning compliance documentation to technical handoff." },
    { t1: "Corporate Training Curriculums", d1: "Design multi-session employee instruction curriculums for modern workspace alignment." },
    { t1: "Peer Appraisals Review Matrix", d1: "Formulate constructive peer-evaluation rubrics encouraging clear career objectives." },
    { t1: "Mediation Path Dispute Mapping", d1: "Map structural mediation dialogue roadmaps prioritizing psychological workplace safety." },
    { t1: "Engagement Feedback Audits", d1: "Draft comprehensive corporate feedback questionnaires focused on retention markers." },
    { t1: "Compliance Audits Walkthroughs", d1: "Examine regional legal code obligations, workspace safety standards, and offboarding files." }
  ],
  "HR Management": [
    { t1: "HR Management Sourcing", d1: "Structure highly engaging open-role job description posts optimizing for search." },
    { t1: "Structured Interview Systems", d1: "Engineer a standardized 6-question initial interview rubric template score sheet." },
    { t1: "New Hire Path Onboarding", d1: "Establish complete checklist processes spanning compliance documentation to technical handoff." },
    { t1: "Corporate Development Plans", d1: "Design multi-session employee instruction curriculums for modern workspace alignment." },
    { t1: "Appraisal Rubrics Development", d1: "Formulate constructive peer-evaluation rubrics encouraging clear career objectives." },
    { t1: "Dispute Mediation Rules", d1: "Map structural mediation dialogue roadmaps prioritizing workplace safety." },
    { t1: "Retention Engagement Metrics", d1: "Draft comprehensive corporate feedback questionnaires focused on retention markers." },
    { t1: "Regulatory Compliance Audit", d1: "Examine regional legal code obligations, workspace safety standards, and offboarding files." }
  ],
  "HR": [
    { t1: "JD Formulating Recruitment", d1: "Structure highly engaging open-role job description posts optimizing for search." },
    { t1: "Standard Interview Rubrics", d1: "Engineer a standardized 6-question initial interview rubric template score sheet." },
    { t1: "Employee Lifecycle Systems", d1: "Establish complete checklist processes spanning compliance documentation to technical handoff." },
    { t1: "Training Operations Program", d1: "Design multi-session employee instruction curriculums for modern workspace alignment." },
    { t1: "Structured Appraisal Loops", d1: "Formulate constructive peer-evaluation rubrics encouraging clear career objectives." },
    { t1: "Conflict Resolution Protocol", d1: "Map structural mediation dialogue roadmaps prioritizing workplace safety." },
    { t1: "Employee Opinion Climate Survey", d1: "Draft comprehensive corporate feedback questionnaires focused on retention markers." },
    { t1: "HR Compliance Risk Register", d1: "Examine regional legal code obligations, workspace safety standards, and offboarding files." }
  ],
  "Space Intern": [
    { t1: "Orbital Gravity Vectors Plan", d1: "Calculate planetary escape velocity parameters and classify trajectory ellipse elements." },
    { t1: "Constellations Signal Coverage", d1: "Graph functional communication coverages using standard coordinates databases." },
    { t1: "Thrust Propulsion Specific Impulse", d1: "Compare liquid propellant specific impulses against alternative ion thrust motors." },
    { t1: "Stars Spectral Chemistry Analysis", d1: "Analyze emission wave lengths to list likely chemical markers found on remote planetoids." },
    { t1: "Signal Noise Reduction Filters", d1: "Implement standard algorithmic approaches to clean stellar broadcast data feeds." },
    { t1: "Life Supports Suit Schematics", d1: "Map thermal air-circulation requirements required inside extravehicular mobility suits." },
    { t1: "Safe Landing Elevation Plot", d1: "Examine digital terrain elevation maps to choose optimal safe low-slope landing sites." },
    { t1: "Probe Mission Trajectory Draft", d1: "Author a formal 1000-word research abstract detailing deep-space probe trajectory designs." }
  ],
  "Space Research": [
    { t1: "Orbital Mechanics Elements", d1: "Calculate planetary escape velocity parameters and classify trajectory ellipse elements." },
    { t1: "Satellite Coverage Maps", d1: "Graph functional communication coverages using standard coordinates databases." },
    { t1: "Propulsion Motor Comparison", d1: "Compare liquid propellant specific impulses against alternative ion thrust motors." },
    { t1: "Remote Spectral Chemistry Analysis", d1: "Analyze emission wave lengths to list likely chemical markers found on remote planetoids." },
    { t1: "Stellar Broadcast Noise Clean", d1: "Implement standard algorithmic approaches to clean stellar broadcast data feeds." },
    { t1: "Environmental Mobility Suit life", d1: "Map thermal air-circulation requirements required inside extravehicular mobility suits." },
    { t1: "Landing Site Slopes Study", d1: "Examine digital terrain elevation maps to choose optimal safe low-slope landing sites." },
    { t1: "Stellar Trajectory Research Abstract", d1: "Author a formal 1000-word research abstract detailing deep-space probe trajectory designs." }
  ],
  "Venture Capital": [
    { t1: "Deals Sourcing Discovery", d1: "Filter 5 promising early-stage companies inside specific industry landscapes." },
    { t1: "Pitch Deck Slicing Analysis", d1: "Evaluate early startup funding decks, pinpointing customer acquisition cost concerns." },
    { t1: "Cap Tables Dilution Models", d1: "Draft share allocation calculations illustrating series-A dilution outcomes." },
    { t1: "Technical Governance Audit Sheet", d1: "Compile exhaustive checklist templates detailing technical and corporate governance risk." },
    { t1: "TAM SAM SOM Segment Estimates", d1: "Run TAM, SAM, and SOM analyses to confirm addressable monetization spaces." },
    { t1: "Startup Evaluation Metrics List", d1: "Formulate scorecard valuations explaining pre-money vs post-money agreements." },
    { t1: "Investment Thesis Proposal Memo", d1: "Draft standard investment proposals detailing the core entry deal thesis." },
    { t1: "Recent Exit Multiples Comparative", d1: "Examine recent acquisitions to determine realistic multiples." }
  ],
  "Finance": [
    { t1: "EBITDA Margin Analytics", d1: "Examine operational revenue, trace cost of goods sold, and check EBITDA margins." },
    { t1: "NPV Models Discounted Forecast", d1: "Create structural templates calculating current NPV valuations via future cash flows." },
    { t1: "Modern Portfolio Risk Allocation", d1: "Calculate historical yields to model optimal target-risk assets weight balances." },
    { t1: "Amortization Debts Structuring", d1: "Examine amortization schedules, comparing senior secure issues against mezzanine notes." },
    { t1: "Cash Cycles Days Sales Outstanding", d1: "Analyze days sales outstanding to identify cash collection process improvements." },
    { t1: "Statistical Fraud Forensic Audit", d1: "Deploy standard statistical assays to spot outliers in cost reporting files." },
    { t1: "Derivative Swaps Risk Hedge", d1: "Diagram complex puts and options setups mapped against commodity price movements." },
    { t1: "Multi-entity Consolidate Balance", d1: "Prepare multi-entity balance sheets, factoring currency translation rates." }
  ],
  "Business Analyst": [
    { t1: "BRD System Specifications", d1: "Formulate core specifications translating complex user needs to technical workflows." },
    { t1: "As-Is Flow charts Mapped Futures", d1: "Visualize current inefficient operational states mapped against streamlined futures." },
    { t1: "Querying Warehouse Performance SQL", d1: "Create queries parsing product performance indicators from warehouse tables." },
    { t1: "Acceptance Testing Stories Epics", d1: "Map detailed feature specifications complete with user acceptance tests." },
    { t1: "System Upgrade Dependencies Deck", d1: "Outline prospective software changes, listing risk trade-offs and dependencies." },
    { t1: "UAT Release Checks Checklist", d1: "Establish step-by-step validator checksheets to confirm correct system releases." },
    { t1: "Root Cause Fishbone Diagrams", d1: "Deploy standard Ishikawa diagram structures to trace persistent customer delays." },
    { t1: "Efficiency Recommendation ROI", d1: "Compile executive recommendation summaries illustrating process ROI projections." }
  ],
  "Vibe Coding": [
    { t1: "Few-Shot Prompt Engineering Labs", d1: "Craft zero-shot and few-shot instruction strings to build simple app components." },
    { t1: "Web Audio Canvas Sequencers", d1: "Wire generative prompt steps to assemble highly responsive interactive particle grids." },
    { t1: "CSS Tailwinds Card Aesthetics", d1: "Instruct AI generators to format elegant web cards complete with fluid hover animations." },
    { t1: "Unified API Integrations Glue", d1: "Formulate pipeline routines that link disjoint data APIs with simple clean displays." },
    { t1: "Diagnostics & Prompt Error Fix", d1: "Locate and resolve performance bottlenecks by loading error logs as prompt contexts." },
    { t1: "Live Web Instruments Synth Grid", d1: "Synthesize virtual instruments or grid panels utilizing Web Audio API nodes." },
    { t1: "Local IndexedDB State Persistence", d1: "Assemble full client lists persisting to browser environments with zero servers." },
    { t1: "AI Prompted Capstone Masterpiece", d1: "Build and release a signature interactive app that demonstrates the agility of prompt-driven coding." }
  ]
};

module.exports = { DOMAINS_TECH, DOMAINS_BUSINESS, DOMAIN_TEMPLATES };

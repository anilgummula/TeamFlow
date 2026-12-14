--
-- PostgreSQL database dump
--

\restrict jEf8hcR9LG8LsRSM703eOdZJbSpZyGSfPyR9azUdwEfAjfDC0WsGRAcRrDgP3XS

-- Dumped from database version 16.16
-- Dumped by pg_dump version 16.16

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.account (
    id text NOT NULL,
    "accountId" text NOT NULL,
    "providerId" text NOT NULL,
    "userId" text NOT NULL,
    "accessToken" text,
    "refreshToken" text,
    "idToken" text,
    "accessTokenExpiresAt" timestamp with time zone,
    "refreshTokenExpiresAt" timestamp with time zone,
    scope text,
    password text,
    "createdAt" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


ALTER TABLE public.account OWNER TO teamflow;

--
-- Name: approvals; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.approvals (
    id integer NOT NULL,
    task_id integer NOT NULL,
    requester_id text NOT NULL,
    approver_id text NOT NULL,
    from_status text NOT NULL,
    to_status text NOT NULL,
    message text DEFAULT ''::text NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    response text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_at timestamp with time zone,
    CONSTRAINT approvals_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])))
);


ALTER TABLE public.approvals OWNER TO teamflow;

--
-- Name: approvals_id_seq; Type: SEQUENCE; Schema: public; Owner: teamflow
--

CREATE SEQUENCE public.approvals_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.approvals_id_seq OWNER TO teamflow;

--
-- Name: approvals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: teamflow
--

ALTER SEQUENCE public.approvals_id_seq OWNED BY public.approvals.id;


--
-- Name: departments; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.departments (
    id integer NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL
);


ALTER TABLE public.departments OWNER TO teamflow;

--
-- Name: departments_id_seq; Type: SEQUENCE; Schema: public; Owner: teamflow
--

CREATE SEQUENCE public.departments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.departments_id_seq OWNER TO teamflow;

--
-- Name: departments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: teamflow
--

ALTER SEQUENCE public.departments_id_seq OWNED BY public.departments.id;


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.notifications (
    id integer NOT NULL,
    user_id text NOT NULL,
    body text NOT NULL,
    link text DEFAULT ''::text NOT NULL,
    read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.notifications OWNER TO teamflow;

--
-- Name: notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: teamflow
--

CREATE SEQUENCE public.notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.notifications_id_seq OWNER TO teamflow;

--
-- Name: notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: teamflow
--

ALTER SEQUENCE public.notifications_id_seq OWNED BY public.notifications.id;


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.profiles (
    user_id text NOT NULL,
    role text NOT NULL,
    department_id integer,
    active boolean DEFAULT true NOT NULL,
    job_title text DEFAULT ''::text NOT NULL,
    phone text DEFAULT ''::text NOT NULL,
    address text DEFAULT ''::text NOT NULL,
    linkedin text DEFAULT ''::text NOT NULL,
    instagram text DEFAULT ''::text NOT NULL,
    avatar bytea,
    avatar_version integer DEFAULT 0 NOT NULL,
    CONSTRAINT profiles_check CHECK (((role = 'md'::text) OR (department_id IS NOT NULL))),
    CONSTRAINT profiles_role_check CHECK ((role = ANY (ARRAY['md'::text, 'manager'::text, 'employee'::text])))
);


ALTER TABLE public.profiles OWNER TO teamflow;

--
-- Name: session; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.session (
    id text NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    token text NOT NULL,
    "createdAt" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "ipAddress" text,
    "userAgent" text,
    "userId" text NOT NULL
);


ALTER TABLE public.session OWNER TO teamflow;

--
-- Name: task_events; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.task_events (
    id integer NOT NULL,
    task_id integer NOT NULL,
    actor_id text,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.task_events OWNER TO teamflow;

--
-- Name: task_events_id_seq; Type: SEQUENCE; Schema: public; Owner: teamflow
--

CREATE SEQUENCE public.task_events_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.task_events_id_seq OWNER TO teamflow;

--
-- Name: task_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: teamflow
--

ALTER SEQUENCE public.task_events_id_seq OWNED BY public.task_events.id;


--
-- Name: task_notes; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.task_notes (
    id integer NOT NULL,
    task_id integer NOT NULL,
    author_id text,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.task_notes OWNER TO teamflow;

--
-- Name: task_notes_id_seq; Type: SEQUENCE; Schema: public; Owner: teamflow
--

CREATE SEQUENCE public.task_notes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.task_notes_id_seq OWNER TO teamflow;

--
-- Name: task_notes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: teamflow
--

ALTER SEQUENCE public.task_notes_id_seq OWNED BY public.task_notes.id;


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.tasks (
    id integer NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    department_id integer NOT NULL,
    assignee_id text,
    created_by text,
    priority text DEFAULT 'medium'::text NOT NULL,
    status text DEFAULT 'not_started'::text NOT NULL,
    due_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tasks_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text]))),
    CONSTRAINT tasks_status_check CHECK ((status = ANY (ARRAY['not_started'::text, 'in_progress'::text, 'on_hold'::text, 'finished'::text])))
);


ALTER TABLE public.tasks OWNER TO teamflow;

--
-- Name: tasks_id_seq; Type: SEQUENCE; Schema: public; Owner: teamflow
--

CREATE SEQUENCE public.tasks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.tasks_id_seq OWNER TO teamflow;

--
-- Name: tasks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: teamflow
--

ALTER SEQUENCE public.tasks_id_seq OWNED BY public.tasks.id;


--
-- Name: user; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public."user" (
    id text NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    "emailVerified" boolean NOT NULL,
    image text,
    "createdAt" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."user" OWNER TO teamflow;

--
-- Name: verification; Type: TABLE; Schema: public; Owner: teamflow
--

CREATE TABLE public.verification (
    id text NOT NULL,
    identifier text NOT NULL,
    value text NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.verification OWNER TO teamflow;

--
-- Name: approvals id; Type: DEFAULT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.approvals ALTER COLUMN id SET DEFAULT nextval('public.approvals_id_seq'::regclass);


--
-- Name: departments id; Type: DEFAULT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.departments ALTER COLUMN id SET DEFAULT nextval('public.departments_id_seq'::regclass);


--
-- Name: notifications id; Type: DEFAULT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.notifications ALTER COLUMN id SET DEFAULT nextval('public.notifications_id_seq'::regclass);


--
-- Name: task_events id; Type: DEFAULT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_events ALTER COLUMN id SET DEFAULT nextval('public.task_events_id_seq'::regclass);


--
-- Name: task_notes id; Type: DEFAULT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_notes ALTER COLUMN id SET DEFAULT nextval('public.task_notes_id_seq'::regclass);


--
-- Name: tasks id; Type: DEFAULT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.tasks ALTER COLUMN id SET DEFAULT nextval('public.tasks_id_seq'::regclass);


--
-- Data for Name: account; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.account (id, "accountId", "providerId", "userId", "accessToken", "refreshToken", "idToken", "accessTokenExpiresAt", "refreshTokenExpiresAt", scope, password, "createdAt", "updatedAt") FROM stdin;
ijjICn267BtUljJNjnmA7IuoDssO4QA1	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	credential	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	\N	\N	\N	\N	\N	\N	c67746dcf326e2f205a700ae228c97ad:95199bfdf132996581f364954b4198729f32e206db32f40ef68b29589f3b10870269e413591f754f12ad617c3917887c46743832a129d0ebcc5cb44803fd0e14	2026-12-13 22:15:15.371+00	2026-12-13 22:15:15.371+00
Ov53wIqBa5unhUCP0Yvragdcb6La8AKw	lBHALoa5MqqYcaYMw0j50zNEmbl7g0hh	credential	lBHALoa5MqqYcaYMw0j50zNEmbl7g0hh	\N	\N	\N	\N	\N	\N	a068d91da933637383ff46ac1f973de6:7382ef1550b062a97d1242ad1be8534ad9b86dad56469e5431509f80de2f96ce64598d4d00d758394010fd1e88f521e5d15fc76baed91b84717bc0f5cc33dab0	2026-12-13 22:15:22.583+00	2026-12-13 22:15:22.583+00
xvTg9KPtJseenKF6xTc7NHl8ibMgiGHl	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	credential	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	\N	\N	\N	\N	\N	\N	3242adc96f70b54a5f0b2733136a8ade:45ddbd510347256fdc72434a7a47bfe016d733e4f87d63e66e9ebd532cbd296a815ecbef67fac8eb2021471859c23918f565ed561647e76d5218fff936fdb8c2	2026-12-13 22:15:22.79+00	2026-12-13 22:15:22.79+00
CwH9R13xH07r9fTmNv7pxKvhj0cQ7Yy3	215LgiYMvJVG77PRuEHW5BdyeiptdZ3g	credential	215LgiYMvJVG77PRuEHW5BdyeiptdZ3g	\N	\N	\N	\N	\N	\N	25ed15f23488f5699a1fb443054d5f9d:aa73a4a40f9eb1b1f58a7d52be9dc15c441575cf7360236b6a466b73fbb5028564b8b730484c77c00a44d70a2c30474b3f1429ce38949020643c55922d0a7fbf	2026-12-13 22:15:23.317+00	2026-12-13 22:15:23.317+00
RRC4YCySTsyxpus33OmGVWa384qn0uYF	KsITVGmXFALiCdlDhTYcqBiPsMGh72Xf	credential	KsITVGmXFALiCdlDhTYcqBiPsMGh72Xf	\N	\N	\N	\N	\N	\N	78e09e87f6aa7ebabb19abca3f5ba891:4e90e5dcbe39fe40ac0b94c24e46ad26b7082869ff41a0dd89b7090d0fe1f39e391ec6168c2ea04ebeba4dc9ab9b471b67452c09b299a5a57449cf1cbfc03b39	2026-12-13 22:15:23.452+00	2026-12-13 22:15:23.452+00
dAk4Qkl4JTySiLGZ8Pj4MI2gEkbfWxiD	qfbFwDF4EAhYu3ouhf3VJaZXWVkRE0ZD	credential	qfbFwDF4EAhYu3ouhf3VJaZXWVkRE0ZD	\N	\N	\N	\N	\N	\N	f9189eb8908cf6fe6d2201216c0e41b5:602dea8ea25728b430525d527abd51c41f58fbb244ea62e8ca4b68f4276014266e458115e6af68884dd93460dcea0f4f311fbf5447c46419a9c9cc7454ec95a3	2026-12-13 22:15:23.517+00	2026-12-13 22:15:23.517+00
AhNWhkA58vBkSSPUPuNi0oDDNHv3UvF1	miuiXuoqGJ1YQijL8m8rMsZ3PmEi4IFi	credential	miuiXuoqGJ1YQijL8m8rMsZ3PmEi4IFi	\N	\N	\N	\N	\N	\N	1a844e037b9732b24fde7a17e3113a1f:4954519b323ab4651208865f49dfd410d7a0d2638e135d6834831160af96a349fc4a06cc0c5397417226d87da9e5123c2e23b1beb174e3eb00b087b0a13c395e	2026-12-13 22:15:23.582+00	2026-12-13 22:15:23.582+00
CwHsgc7rYwMueFZjchqgrzLLBR50Qogb	xTb9NcqFx3DHihzbsHme4JKtN7tGdHJz	credential	xTb9NcqFx3DHihzbsHme4JKtN7tGdHJz	\N	\N	\N	\N	\N	\N	7fec0dc4847178dc6e4c3945f2cde17d:dc695c77cee02ed4d627dc10d5bf000f2dd9c1d1a67523c518fa0a323c89a5627d268a5c0375d6a04f459f35b39f5ac0fdf101b049b8cacdf378984b1851fd7d	2026-12-13 22:15:23.652+00	2026-12-13 22:15:23.652+00
Z84S8HVH5NTTtszaKcRTuIOXPlY2bcjR	KaR3AaMY6Bqe86NtcaZYnlUD4icx5LLa	credential	KaR3AaMY6Bqe86NtcaZYnlUD4icx5LLa	\N	\N	\N	\N	\N	\N	c792ec6e1da67002d2bc4352d6462bfb:fbc3c8ffae932ab13222f474d3572c83613677a4d3de6e40046f30c9937402245cd81b37436eeca1fd9cde9ca69ef0ce1551e9edaa71a4c9295ec3d8df407892	2026-12-13 22:15:23.726+00	2026-12-13 22:15:23.726+00
nagdV5VzsXJv241Dne4sT9Tz0KqP8ZDP	LteloJ3Oh4KsNZUyzAV8293tnqylTZLJ	credential	LteloJ3Oh4KsNZUyzAV8293tnqylTZLJ	\N	\N	\N	\N	\N	\N	e8f24f7daf6d96189e5cbe6a04efaa1f:78cf5f832fe93a839af77aa10257b31ff330ee5a633233c8d05b7e690ee3768c9598261014c9f0feae511b31e66cc3341165861301958c347ecc41f0bdc6598d	2026-12-13 22:15:23.792+00	2026-12-13 22:15:23.792+00
\.


--
-- Data for Name: approvals; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.approvals (id, task_id, requester_id, approver_id, from_status, to_status, message, state, response, created_at, decided_at) FROM stdin;
1	2	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	in_progress	on_hold	hi sir i need approval for this	approved	approved	2026-12-13 22:33:39.659921+00	2026-12-13 22:34:18.257161+00
2	1	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	lBHALoa5MqqYcaYMw0j50zNEmbl7g0hh	in_progress	on_hold	Please approve priya	approved	approved.	2026-12-14 07:17:02.373041+00	2026-12-14 07:17:44.457718+00
\.


--
-- Data for Name: departments; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.departments (id, name, description) FROM stdin;
1	Analyst	Business and data analysis
2	IT	Systems, apps and infrastructure
3	HR	People and hiring
4	Economics	Economic research and forecasting
\.


--
-- Data for Name: notifications; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.notifications (id, user_id, body, link, read, created_at) FROM stdin;
1	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Daniel Okoye started: Update DNS records after VM cutover	#/task/2	t	2026-12-13 22:33:08.148068+00
2	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Daniel Okoye needs your approval: Update DNS records after VM cutover	#/approvals	t	2026-12-13 22:33:39.659921+00
3	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	Managing Director approved your request on: Update DNS records after VM cutover	#/task/2	t	2026-12-13 22:34:18.257161+00
4	lBHALoa5MqqYcaYMw0j50zNEmbl7g0hh	Daniel Okoye needs your approval: Migrate file server to new datacenter	#/approvals	t	2026-12-14 07:17:02.373041+00
5	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	Priya Nair approved your request on: Migrate file server to new datacenter	#/task/1	t	2026-12-14 07:17:44.457718+00
6	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Daniel Okoye added a note on: Migrate file server to new datacenter	#/task/1	f	2026-12-14 07:18:52.763598+00
\.


--
-- Data for Name: profiles; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.profiles (user_id, role, department_id, active, job_title, phone, address, linkedin, instagram, avatar, avatar_version) FROM stdin;
UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	md	\N	t	Managing Director					\N	0
lBHALoa5MqqYcaYMw0j50zNEmbl7g0hh	manager	2	t	Team Manager					\N	0
DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	employee	2	t	IT Specialist					\N	0
215LgiYMvJVG77PRuEHW5BdyeiptdZ3g	employee	2	t	IT Specialist					\N	0
KsITVGmXFALiCdlDhTYcqBiPsMGh72Xf	manager	1	t	Team Manager					\N	0
qfbFwDF4EAhYu3ouhf3VJaZXWVkRE0ZD	employee	1	t	Analyst Specialist					\N	0
miuiXuoqGJ1YQijL8m8rMsZ3PmEi4IFi	manager	3	t	Team Manager					\N	0
xTb9NcqFx3DHihzbsHme4JKtN7tGdHJz	employee	3	t	HR Specialist					\N	0
KaR3AaMY6Bqe86NtcaZYnlUD4icx5LLa	manager	4	t	Team Manager					\N	0
LteloJ3Oh4KsNZUyzAV8293tnqylTZLJ	employee	4	t	Economics Specialist					\N	0
\.


--
-- Data for Name: session; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.session (id, "expiresAt", token, "createdAt", "updatedAt", "ipAddress", "userAgent", "userId") FROM stdin;
HSc926yBt5yq2Cqb4qAm1X1ExOq3CxD1	2026-12-20 22:26:25.873+00	jsHMrYj36If320ljkakHq7q57tyTG5rU	2026-12-13 22:26:25.873+00	2026-12-13 22:26:25.873+00	49.238.33.131	Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ
aRqRdsQVtkI6XXtIJDTleuZDg6PxF4kT	2026-12-20 22:32:54.507+00	KljSrc5NhPwgGS6YPFCEo61OorOgtX3K	2026-12-13 22:32:54.507+00	2026-12-13 22:32:54.507+00	49.238.33.131	Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.8154.57 Mobile/15E148 Safari/604.1	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw
nW9qWjpW9Zi0VIfglnL7uruHfxKgEdkc	2026-12-21 07:49:07.634+00	FvMESOLJcT27wxeJV2EutXJ2MnpmTZRJ	2026-12-14 07:49:07.634+00	2026-12-14 07:49:07.634+00	103.164.200.74	Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw
u1fwVCGMFlciYZeJissWnmhYiF6Sck4M	2026-12-21 07:52:08.087+00	Tb13zJh8xu07kpfBy5l7hyxbbIf1JMeI	2026-12-14 07:52:08.087+00	2026-12-14 07:52:08.087+00	103.164.200.74	Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ
\.


--
-- Data for Name: task_events; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.task_events (id, task_id, actor_id, body, created_at) FROM stdin;
1	1	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
2	2	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
3	3	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
4	4	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
5	5	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
6	6	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
7	7	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
8	8	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Created the task	2026-12-13 22:15:21.895029+00
9	2	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	Started working	2026-12-13 22:33:08.148068+00
10	2	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	Requested approval to move to On hold	2026-12-13 22:33:39.659921+00
11	2	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Approved the move to On hold: approved	2026-12-13 22:34:18.257161+00
12	1	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	Requested approval to move to On hold	2026-12-14 07:17:02.373041+00
13	1	lBHALoa5MqqYcaYMw0j50zNEmbl7g0hh	Approved the move to On hold: approved.	2026-12-14 07:17:44.457718+00
14	1	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	Added a note	2026-12-14 07:18:52.763598+00
\.


--
-- Data for Name: task_notes; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.task_notes (id, task_id, author_id, body, created_at) FROM stdin;
1	1	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	just got approval from priya working on it	2026-12-14 07:18:52.763598+00
\.


--
-- Data for Name: tasks; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.tasks (id, title, description, department_id, assignee_id, created_by, priority, status, due_date, created_at, updated_at) FROM stdin;
3	Fix nightly backup job	Demo task. Add notes, start work or request approval.	2	215LgiYMvJVG77PRuEHW5BdyeiptdZ3g	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	high	on_hold	2026-12-11	2026-12-13 22:15:21.895029+00	2026-12-13 22:15:21.895029+00
4	Rotate VPN certificates	Demo task. Add notes, start work or request approval.	2	215LgiYMvJVG77PRuEHW5BdyeiptdZ3g	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	low	finished	2026-12-07	2026-12-13 22:15:21.895029+00	2026-12-13 22:15:21.895029+00
5	Quarterly sales variance report	Demo task. Add notes, start work or request approval.	1	qfbFwDF4EAhYu3ouhf3VJaZXWVkRE0ZD	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	high	in_progress	2026-12-16	2026-12-13 22:15:21.895029+00	2026-12-13 22:15:21.895029+00
6	Clean up customer dataset	Demo task. Add notes, start work or request approval.	1	qfbFwDF4EAhYu3ouhf3VJaZXWVkRE0ZD	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	low	not_started	2026-12-27	2026-12-13 22:15:21.895029+00	2026-12-13 22:15:21.895029+00
7	Onboarding checklist for new hires	Demo task. Add notes, start work or request approval.	3	xTb9NcqFx3DHihzbsHme4JKtN7tGdHJz	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	medium	in_progress	2026-12-20	2026-12-13 22:15:21.895029+00	2026-12-13 22:15:21.895029+00
8	Inflation impact forecast	Demo task. Add notes, start work or request approval.	4	LteloJ3Oh4KsNZUyzAV8293tnqylTZLJ	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	medium	not_started	2026-12-25	2026-12-13 22:15:21.895029+00	2026-12-13 22:15:21.895029+00
2	Update DNS records after VM cutover	Demo task. Add notes, start work or request approval.	2	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	medium	on_hold	2026-12-22	2026-12-13 22:15:21.895029+00	2026-12-13 22:34:18.257161+00
1	Migrate file server to new datacenter	Demo task. Add notes, start work or request approval.	2	DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	high	on_hold	2026-12-18	2026-12-13 22:15:21.895029+00	2026-12-14 07:18:52.763598+00
\.


--
-- Data for Name: user; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public."user" (id, name, email, "emailVerified", image, "createdAt", "updatedAt") FROM stdin;
UAVI4xIq3tM7NDGrbftbDctGYFGQ4yHJ	Managing Director	raju@company.com	t	\N	2026-12-13 22:15:15.364+00	2026-12-13 22:15:15.364+00
lBHALoa5MqqYcaYMw0j50zNEmbl7g0hh	Priya Nair	priya@demo.local	t	\N	2026-12-13 22:15:22.579+00	2026-12-13 22:15:22.579+00
DIG3wax4xbZEAP2WnS6QGDqPakjsrAvw	Daniel Okoye	daniel@demo.local	t	\N	2026-12-13 22:15:22.785+00	2026-12-13 22:15:22.785+00
215LgiYMvJVG77PRuEHW5BdyeiptdZ3g	Asha Kumar	asha@demo.local	t	\N	2026-12-13 22:15:23.315+00	2026-12-13 22:15:23.315+00
KsITVGmXFALiCdlDhTYcqBiPsMGh72Xf	Rahul Mehta	rahul@demo.local	t	\N	2026-12-13 22:15:23.449+00	2026-12-13 22:15:23.449+00
qfbFwDF4EAhYu3ouhf3VJaZXWVkRE0ZD	Sara Thomas	sara@demo.local	t	\N	2026-12-13 22:15:23.515+00	2026-12-13 22:15:23.515+00
miuiXuoqGJ1YQijL8m8rMsZ3PmEi4IFi	Neha Rao	neha@demo.local	t	\N	2026-12-13 22:15:23.579+00	2026-12-13 22:15:23.579+00
xTb9NcqFx3DHihzbsHme4JKtN7tGdHJz	Arjun Das	arjun@demo.local	t	\N	2026-12-13 22:15:23.65+00	2026-12-13 22:15:23.65+00
KaR3AaMY6Bqe86NtcaZYnlUD4icx5LLa	Vikram Shah	vikram@demo.local	t	\N	2026-12-13 22:15:23.723+00	2026-12-13 22:15:23.723+00
LteloJ3Oh4KsNZUyzAV8293tnqylTZLJ	Meera Iyer	meera@demo.local	t	\N	2026-12-13 22:15:23.79+00	2026-12-13 22:15:23.79+00
\.


--
-- Data for Name: verification; Type: TABLE DATA; Schema: public; Owner: teamflow
--

COPY public.verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt") FROM stdin;
\.


--
-- Name: approvals_id_seq; Type: SEQUENCE SET; Schema: public; Owner: teamflow
--

SELECT pg_catalog.setval('public.approvals_id_seq', 2, true);


--
-- Name: departments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: teamflow
--

SELECT pg_catalog.setval('public.departments_id_seq', 4, true);


--
-- Name: notifications_id_seq; Type: SEQUENCE SET; Schema: public; Owner: teamflow
--

SELECT pg_catalog.setval('public.notifications_id_seq', 6, true);


--
-- Name: task_events_id_seq; Type: SEQUENCE SET; Schema: public; Owner: teamflow
--

SELECT pg_catalog.setval('public.task_events_id_seq', 14, true);


--
-- Name: task_notes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: teamflow
--

SELECT pg_catalog.setval('public.task_notes_id_seq', 1, true);


--
-- Name: tasks_id_seq; Type: SEQUENCE SET; Schema: public; Owner: teamflow
--

SELECT pg_catalog.setval('public.tasks_id_seq', 8, true);


--
-- Name: account account_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT account_pkey PRIMARY KEY (id);


--
-- Name: approvals approvals_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.approvals
    ADD CONSTRAINT approvals_pkey PRIMARY KEY (id);


--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (user_id);


--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (id);


--
-- Name: session session_token_key; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_token_key UNIQUE (token);


--
-- Name: task_events task_events_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_events
    ADD CONSTRAINT task_events_pkey PRIMARY KEY (id);


--
-- Name: task_notes task_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_notes
    ADD CONSTRAINT task_notes_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: user user_email_key; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_email_key UNIQUE (email);


--
-- Name: user user_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_pkey PRIMARY KEY (id);


--
-- Name: verification verification_pkey; Type: CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.verification
    ADD CONSTRAINT verification_pkey PRIMARY KEY (id);


--
-- Name: account_userId_idx; Type: INDEX; Schema: public; Owner: teamflow
--

CREATE INDEX "account_userId_idx" ON public.account USING btree ("userId");


--
-- Name: departments_name; Type: INDEX; Schema: public; Owner: teamflow
--

CREATE UNIQUE INDEX departments_name ON public.departments USING btree (lower(name));


--
-- Name: notifications_user; Type: INDEX; Schema: public; Owner: teamflow
--

CREATE INDEX notifications_user ON public.notifications USING btree (user_id, id DESC);


--
-- Name: one_manager_per_department; Type: INDEX; Schema: public; Owner: teamflow
--

CREATE UNIQUE INDEX one_manager_per_department ON public.profiles USING btree (department_id) WHERE ((role = 'manager'::text) AND active);


--
-- Name: one_pending_approval; Type: INDEX; Schema: public; Owner: teamflow
--

CREATE UNIQUE INDEX one_pending_approval ON public.approvals USING btree (task_id) WHERE (state = 'pending'::text);


--
-- Name: session_userId_idx; Type: INDEX; Schema: public; Owner: teamflow
--

CREATE INDEX "session_userId_idx" ON public.session USING btree ("userId");


--
-- Name: verification_identifier_idx; Type: INDEX; Schema: public; Owner: teamflow
--

CREATE INDEX verification_identifier_idx ON public.verification USING btree (identifier);


--
-- Name: account account_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: approvals approvals_approver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.approvals
    ADD CONSTRAINT approvals_approver_id_fkey FOREIGN KEY (approver_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: approvals approvals_requester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.approvals
    ADD CONSTRAINT approvals_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: approvals approvals_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.approvals
    ADD CONSTRAINT approvals_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: profiles profiles_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id);


--
-- Name: profiles profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: session session_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: task_events task_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_events
    ADD CONSTRAINT task_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: task_events task_events_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_events
    ADD CONSTRAINT task_events_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: task_notes task_notes_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_notes
    ADD CONSTRAINT task_notes_author_id_fkey FOREIGN KEY (author_id) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: task_notes task_notes_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.task_notes
    ADD CONSTRAINT task_notes_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_assignee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: tasks tasks_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: tasks tasks_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: teamflow
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id);


--
-- PostgreSQL database dump complete
--

\unrestrict jEf8hcR9LG8LsRSM703eOdZJbSpZyGSfPyR9azUdwEfAjfDC0WsGRAcRrDgP3XS


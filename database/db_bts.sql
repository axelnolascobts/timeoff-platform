--
-- PostgreSQL database dump
--

\restrict 5qRMWjuA2eNmMCMS7wfVJUMznQFneGjg20XcLdcSGWpTIXiTgc3v8YqYA1rhKAe

-- Dumped from database version 18.0
-- Dumped by pg_dump version 18.0

-- Started on 2025-11-12 08:47:58

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- TOC entry 232 (class 1255 OID 18809)
-- Name: create_user_balances(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.create_user_balances() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Only generate balances if the user role is EMPLOYEE
    IF NEW.role_id = '4b16aead-2cf2-4311-bee7-1ef97f6ed4b6' THEN
        -- Call the function to create/update time off balances
        PERFORM public.get_user_timeoff_balances(NEW.id);
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.create_user_balances() OWNER TO postgres;

--
-- TOC entry 233 (class 1255 OID 18810)
-- Name: create_user_holidays_on_holiday_insert(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.create_user_holidays_on_holiday_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    INSERT INTO user_holidays (user_id, holiday_id, name, date, year, is_recurring, status)
    SELECT 
        u.id,
        NEW.id,
        NEW.name,
        make_date(
            EXTRACT(YEAR FROM NEW.date)::INT,
            EXTRACT(MONTH FROM NEW.date)::INT,
            EXTRACT(DAY FROM NEW.date)::INT
        ),
        EXTRACT(YEAR FROM NEW.date)::INT,
        NEW.is_recurring,
        NEW.status
    FROM users u
    WHERE u.country_id = NEW.country_id
      AND u.contract_type = 'EMPLOYEE';
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.create_user_holidays_on_holiday_insert() OWNER TO postgres;

--
-- TOC entry 246 (class 1255 OID 18811)
-- Name: create_user_holidays_on_user_insert(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.create_user_holidays_on_user_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF (NEW.contract_type = 'EMPLOYEE') THEN
        
        INSERT INTO user_holidays (user_id, holiday_id, name, date, year, is_recurring, status)
        SELECT 
            NEW.id,
            h.id,
            h.name,
            make_date(
                EXTRACT(YEAR FROM CURRENT_DATE)::INT,
                EXTRACT(MONTH FROM h.date)::INT,
                EXTRACT(DAY FROM h.date)::INT
            ),
            EXTRACT(YEAR FROM CURRENT_DATE)::INT,
            h.is_recurring,
            h.status
        FROM holidays h
        WHERE h.country_id = NEW.country_id
          AND h.status = true;

        IF NEW.birth_date IS NOT NULL THEN
            INSERT INTO user_holidays (
                user_id,
                name,
                date,
                year,
                is_recurring,
                status,
                is_custom
            )
            VALUES (
                NEW.id,
                'Birthday',
                make_date(
                    EXTRACT(YEAR FROM CURRENT_DATE)::INT,
                    EXTRACT(MONTH FROM NEW.birth_date)::INT,
                    EXTRACT(DAY FROM NEW.birth_date)::INT
                ),
                EXTRACT(YEAR FROM CURRENT_DATE)::INT,
                true,       
                true,     
                true       
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.create_user_holidays_on_user_insert() OWNER TO postgres;

--
-- TOC entry 247 (class 1255 OID 18812)
-- Name: delete_user_holidays_on_holiday_delete(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.delete_user_holidays_on_holiday_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    DELETE FROM user_holidays
    WHERE holiday_id = OLD.id;

    RETURN OLD;
END;
$$;


ALTER FUNCTION public.delete_user_holidays_on_holiday_delete() OWNER TO postgres;

--
-- TOC entry 248 (class 1255 OID 18813)
-- Name: get_user_timeoff_balances(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.get_user_timeoff_balances(user_id_input uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    user_record RECORD;
    policy_record RECORD;
    rule_record RECORD;
    max_days INT := 0;
    min_seniority_months INT := 0;
    increment_per_year INT := 0;
    months_worked INT;
    years_worked INT;
    months_remaining INT;
    assigned_days INT;
    expires_at DATE;
BEGIN
    -- Get user info
    SELECT id, contract_type, country_id, start_date
    INTO user_record
    FROM users
    WHERE id = user_id_input;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found';
    END IF;

    -- Loop through applicable policies
    FOR policy_record IN
        SELECT p.*, c.year_type
        FROM policies p
        JOIN countries c ON c.id = p.country_id
        WHERE p.country_id = user_record.country_id
          AND p.contract_type = user_record.contract_type
    LOOP
        -- Reset rule values
        max_days := 0;
        min_seniority_months := 0;
        increment_per_year := 0;

        -- Load policy rules
        FOR rule_record IN
            SELECT pr.rule_value, rt.name AS rule_name
            FROM policy_rules pr
            JOIN rule_types rt ON pr.rule_type_id = rt.id
            WHERE pr.policy_id = policy_record.id
        LOOP
            IF rule_record.rule_name = 'Max days per year' THEN
                max_days := rule_record.rule_value;
            ELSIF rule_record.rule_name = 'Min seniority (months)' THEN
                min_seniority_months := rule_record.rule_value;
            ELSIF rule_record.rule_name = 'Vacation increase per year' THEN
                increment_per_year := rule_record.rule_value;
            END IF;
        END LOOP;

        -- Calculate seniority
        months_worked := EXTRACT(YEAR FROM AGE(CURRENT_DATE, user_record.start_date)) * 12
                         + EXTRACT(MONTH FROM AGE(CURRENT_DATE, user_record.start_date));
        years_worked := FLOOR(months_worked / 12);

        -- Calculate assigned days
        IF months_worked < min_seniority_months THEN
            assigned_days := 0;
        ELSE
            assigned_days := max_days + increment_per_year * GREATEST(years_worked - 1, 0);

            -- Prorate if calendar year
            IF LOWER(policy_record.year_type) = 'calendar' THEN
                months_remaining := 12 - EXTRACT(MONTH FROM user_record.start_date)::INT + 1;
                assigned_days := CEIL(assigned_days * months_remaining / 12.0);
            END IF;
        END IF;

        -- Set expiration date
        IF LOWER(policy_record.year_type) = 'calendar' THEN
            expires_at := make_date(EXTRACT(YEAR FROM CURRENT_DATE)::INT, 12, 31);
        ELSE
            expires_at := (user_record.start_date + ((years_worked + 1) * INTERVAL '1 year'))::date - INTERVAL '1 day';
        END IF;

        -- Upsert balance (preserve used and pending)
        INSERT INTO balances (id, user_id, time_off_type_id, year, balance, used, pending, expires_at)
        VALUES (
            gen_random_uuid(),
            user_record.id,
            policy_record.time_off_type_id,
            EXTRACT(YEAR FROM CURRENT_DATE),
            assigned_days,
            0,  -- used
            0,  -- pending
            expires_at
        )
        ON CONFLICT (user_id, time_off_type_id, year)
        DO UPDATE
        SET 
            balance = GREATEST(EXCLUDED.balance, balances.balance),
            expires_at = EXCLUDED.expires_at,
            used = balances.used,
            pending = balances.pending;
    END LOOP;
END;
$$;


ALTER FUNCTION public.get_user_timeoff_balances(user_id_input uuid) OWNER TO postgres;

--
-- TOC entry 249 (class 1255 OID 18814)
-- Name: remove_current_year_balances_for_deleted_policy(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.remove_current_year_balances_for_deleted_policy() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    policy_time_off uuid;
    current_year int;
BEGIN
    -- Get the time_off_type_id of the deleted policy
    policy_time_off := OLD.time_off_type_id;

    -- Current year
    current_year := EXTRACT(YEAR FROM CURRENT_DATE);

    -- Delete balances linked to that policy and the current year
    DELETE FROM balances
    WHERE time_off_type_id = policy_time_off
      AND year = current_year;

    RAISE NOTICE 'Current year balances related to deleted policy % have been removed', OLD.id;

    RETURN OLD;
END;
$$;


ALTER FUNCTION public.remove_current_year_balances_for_deleted_policy() OWNER TO postgres;

--
-- TOC entry 250 (class 1255 OID 18815)
-- Name: trg_update_balances_policy_rule(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.trg_update_balances_policy_rule() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Determine policy_id based on operation
    PERFORM public.update_balances_for_policy(COALESCE(NEW.policy_id, OLD.policy_id));
    RETURN NULL;  -- AFTER triggers for row-level can return NULL
END;
$$;


ALTER FUNCTION public.trg_update_balances_policy_rule() OWNER TO postgres;

--
-- TOC entry 251 (class 1255 OID 18816)
-- Name: update_balance_on_timeoff_approval(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.update_balance_on_timeoff_approval() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Standard time-off request (vacation, leave, etc.)
    IF (NEW.status = 'approved'
        AND OLD.status IS DISTINCT FROM 'approved'
        AND NEW.is_holiday_request = false) THEN

        UPDATE balances
        SET 
            pending = GREATEST(pending - NEW.total_days, 0),
            used = used + NEW.total_days
        WHERE user_id = NEW.user_id
          AND time_off_type_id = NEW.time_off_type_id
          AND year = EXTRACT(YEAR FROM CURRENT_DATE);

    -- Holiday change request (e.g., birthday or custom holiday)
    ELSIF (NEW.status = 'approved'
           AND OLD.status IS DISTINCT FROM 'approved'
           AND NEW.is_holiday_request = true
           AND NEW.user_holiday_id IS NOT NULL) THEN

        UPDATE user_holidays
        SET 
            date = NEW.start_date,
            original_date = COALESCE(original_date, date)
        WHERE id = NEW.user_holiday_id
          AND user_id = NEW.user_id
          AND year = EXTRACT(YEAR FROM CURRENT_DATE);
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.update_balance_on_timeoff_approval() OWNER TO postgres;

--
-- TOC entry 234 (class 1255 OID 18817)
-- Name: update_balance_on_timeoff_rejection(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.update_balance_on_timeoff_rejection() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Standard time-off request (vacation, leave, etc.)
    IF (NEW.status = 'denied' 
        AND OLD.status IS DISTINCT FROM 'denied'
        AND NEW.is_holiday_request = false) THEN

        UPDATE balances
        SET 
            pending = GREATEST(pending - NEW.total_days, 0)
        WHERE user_id = NEW.user_id
          AND time_off_type_id = NEW.time_off_type_id
          AND year = EXTRACT(YEAR FROM CURRENT_DATE);

    -- Holiday change request rejected → restore original date
    ELSIF (NEW.status = 'denied' 
           AND OLD.status IS DISTINCT FROM 'denied'
           AND NEW.is_holiday_request = true
           AND NEW.user_holiday_id IS NOT NULL) THEN

        UPDATE user_holidays
        SET 
            date = COALESCE(original_date, date),
            is_custom = false
        WHERE id = NEW.user_holiday_id
          AND user_id = NEW.user_id
          AND year = EXTRACT(YEAR FROM CURRENT_DATE);
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.update_balance_on_timeoff_rejection() OWNER TO postgres;

--
-- TOC entry 252 (class 1255 OID 18818)
-- Name: update_balances_for_policy(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.update_balances_for_policy(p_policy_id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    policy_record RECORD;
    rule_record RECORD;
    user_record RECORD;
    max_days INT := 0;
    min_seniority_months INT := 0;
    increment_per_year INT := 0;
    months_worked INT;
    years_worked INT;
    months_remaining INT;
    assigned_days INT;
    expires_at DATE;
BEGIN
    -- Get policy and country info
    SELECT p.*, c.year_type
    INTO policy_record
    FROM policies p
    JOIN countries c ON c.id = p.country_id
    WHERE p.id = p_policy_id;

    IF NOT FOUND THEN
        RAISE NOTICE 'Policy not found: %', p_policy_id;
        RETURN;
    END IF;

    -- Load policy rules
    FOR rule_record IN
        SELECT pr.rule_value, rt.name AS rule_name
        FROM policy_rules pr
        JOIN rule_types rt ON rt.id = pr.rule_type_id
        WHERE pr.policy_id = p_policy_id
    LOOP
        IF rule_record.rule_name = 'Max days per year' THEN
            max_days := rule_record.rule_value;
        ELSIF rule_record.rule_name = 'Min seniority (months)' THEN
            min_seniority_months := rule_record.rule_value;
        ELSIF rule_record.rule_name = 'Vacation increase per year' THEN
            increment_per_year := rule_record.rule_value;
        END IF;
    END LOOP;

    -- Iterate users under this policy
    FOR user_record IN
        SELECT id, start_date
        FROM users
        WHERE country_id = policy_record.country_id
          AND contract_type = policy_record.contract_type
    LOOP
        -- Calculate seniority
        months_worked := EXTRACT(YEAR FROM AGE(CURRENT_DATE, user_record.start_date)) * 12
                         + EXTRACT(MONTH FROM AGE(CURRENT_DATE, user_record.start_date));
        years_worked := FLOOR(months_worked / 12);

        -- Determine assigned days
        IF months_worked < min_seniority_months THEN
            assigned_days := 0;
        ELSE
            assigned_days := max_days + increment_per_year * GREATEST(years_worked - 1, 0);

            -- Prorate if calendar year
            IF LOWER(policy_record.year_type) = 'calendar' THEN
                months_remaining := 12 - EXTRACT(MONTH FROM user_record.start_date)::INT + 1;
                assigned_days := CEIL(assigned_days * months_remaining / 12.0);
            END IF;
        END IF;

        -- Set expiration date
        IF LOWER(policy_record.year_type) = 'calendar' THEN
            expires_at := make_date(EXTRACT(YEAR FROM CURRENT_DATE)::INT, 12, 31);
        ELSE
            expires_at := (user_record.start_date + ((years_worked + 1) * INTERVAL '1 year'))::date - INTERVAL '1 day';
        END IF;

        -- Upsert balance (preserve used and pending)
        INSERT INTO balances (id, user_id, time_off_type_id, year, balance, used, pending, expires_at)
        VALUES (
            gen_random_uuid(),
            user_record.id,
            policy_record.time_off_type_id,
            EXTRACT(YEAR FROM CURRENT_DATE),
            assigned_days,
            0,
            0,
            expires_at
        )
        ON CONFLICT (user_id, time_off_type_id, year)
        DO UPDATE
        SET 
            balance = GREATEST(EXCLUDED.balance, balances.balance),
            expires_at = EXCLUDED.expires_at,
            used = balances.used,
            pending = balances.pending;
    END LOOP;

    RAISE NOTICE 'Balances updated for policy % (% year type)', p_policy_id, policy_record.year_type;
END;
$$;


ALTER FUNCTION public.update_balances_for_policy(p_policy_id uuid) OWNER TO postgres;

--
-- TOC entry 253 (class 1255 OID 18819)
-- Name: update_pending_on_timeoff_request(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.update_pending_on_timeoff_request() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Only update pending for non-holiday requests
    IF (TG_OP = 'INSERT' AND NEW.is_holiday_request = false) THEN
        UPDATE balances
        SET 
            pending = pending + NEW.total_days
        WHERE user_id = NEW.user_id
          AND time_off_type_id = NEW.time_off_type_id
          AND year = EXTRACT(YEAR FROM CURRENT_DATE);
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.update_pending_on_timeoff_request() OWNER TO postgres;

--
-- TOC entry 254 (class 1255 OID 18820)
-- Name: update_user_holidays_on_holiday_update(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.update_user_holidays_on_holiday_update() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE user_holidays
    SET 
        name = NEW.name,
        date = make_date(EXTRACT(YEAR FROM NEW.date)::INT,
                         EXTRACT(MONTH FROM NEW.date)::INT,
                         EXTRACT(DAY FROM NEW.date)::INT),
        is_recurring = NEW.is_recurring,
        status = NEW.status
    WHERE holiday_id = NEW.id
      AND is_custom = false;  -- keep user changes intact

    RETURN NEW;
END;
$$;


ALTER FUNCTION public.update_user_holidays_on_holiday_update() OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- TOC entry 219 (class 1259 OID 18821)
-- Name: balances; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.balances (
    id uuid NOT NULL,
    user_id uuid,
    time_off_type_id uuid,
    year integer,
    balance integer,
    used integer,
    expires_at date,
    pending integer DEFAULT 0
);


ALTER TABLE public.balances OWNER TO postgres;

--
-- TOC entry 220 (class 1259 OID 18826)
-- Name: contract_time_off_types; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.contract_time_off_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    contract_type character varying(20) NOT NULL,
    time_off_type_id uuid NOT NULL,
    CONSTRAINT contract_time_off_types_contract_type_check CHECK (((contract_type)::text = ANY (ARRAY[('EMPLOYEE'::character varying)::text, ('CONSULTANT'::character varying)::text])))
);


ALTER TABLE public.contract_time_off_types OWNER TO postgres;

--
-- TOC entry 221 (class 1259 OID 18834)
-- Name: countries; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.countries (
    id uuid NOT NULL,
    name character varying NOT NULL,
    year_type character varying(20) DEFAULT 'CALENDAR'::character varying NOT NULL,
    CONSTRAINT countries_year_type_check CHECK (((year_type)::text = ANY (ARRAY[('CALENDAR'::character varying)::text, ('ANNIVERSARY'::character varying)::text])))
);


ALTER TABLE public.countries OWNER TO postgres;

--
-- TOC entry 222 (class 1259 OID 18844)
-- Name: holidays; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.holidays (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    country_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    date date NOT NULL,
    is_recurring boolean DEFAULT true,
    status boolean DEFAULT true
);


ALTER TABLE public.holidays OWNER TO postgres;

--
-- TOC entry 223 (class 1259 OID 18854)
-- Name: offices; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.offices (
    id uuid NOT NULL,
    name character varying NOT NULL,
    country_id uuid NOT NULL
);


ALTER TABLE public.offices OWNER TO postgres;

--
-- TOC entry 224 (class 1259 OID 18862)
-- Name: policies; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    time_off_type_id uuid NOT NULL,
    country_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    contract_type character varying(50)
);


ALTER TABLE public.policies OWNER TO postgres;

--
-- TOC entry 225 (class 1259 OID 18870)
-- Name: policy_rules; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.policy_rules (
    id uuid NOT NULL,
    policy_id uuid NOT NULL,
    rule_value integer NOT NULL,
    rule_type_id uuid
);


ALTER TABLE public.policy_rules OWNER TO postgres;

--
-- TOC entry 226 (class 1259 OID 18876)
-- Name: roles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.roles (
    id uuid NOT NULL,
    name character varying NOT NULL,
    description text NOT NULL
);


ALTER TABLE public.roles OWNER TO postgres;

--
-- TOC entry 227 (class 1259 OID 18884)
-- Name: rule_types; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.rule_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    time_off_type_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    default_value integer,
    active boolean DEFAULT true
);


ALTER TABLE public.rule_types OWNER TO postgres;

--
-- TOC entry 228 (class 1259 OID 18894)
-- Name: time_off_requests; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.time_off_requests (
    id uuid NOT NULL,
    user_id uuid,
    time_off_type_id uuid,
    start_date date NOT NULL,
    end_date date NOT NULL,
    total_days integer,
    status character varying,
    client_approval character varying,
    office_id uuid,
    request_date date,
    reason text,
    is_holiday_request boolean DEFAULT false,
    user_holiday_id uuid
);


ALTER TABLE public.time_off_requests OWNER TO postgres;

--
-- TOC entry 229 (class 1259 OID 18903)
-- Name: time_off_types; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.time_off_types (
    id uuid NOT NULL,
    name character varying NOT NULL,
    description text NOT NULL,
    impacts_balance boolean DEFAULT true,
    is_paid boolean DEFAULT true
);


ALTER TABLE public.time_off_types OWNER TO postgres;

--
-- TOC entry 230 (class 1259 OID 18913)
-- Name: user_holidays; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.user_holidays (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    holiday_id uuid,
    name character varying(255) NOT NULL,
    date date NOT NULL,
    year integer NOT NULL,
    is_birthday boolean DEFAULT false,
    is_custom boolean DEFAULT false,
    original_date date,
    is_recurring boolean DEFAULT true,
    status boolean DEFAULT true
);


ALTER TABLE public.user_holidays OWNER TO postgres;

--
-- TOC entry 231 (class 1259 OID 18926)
-- Name: users; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.users (
    id uuid NOT NULL,
    first_name character varying NOT NULL,
    last_name character varying NOT NULL,
    email character varying NOT NULL,
    start_date date NOT NULL,
    password character varying NOT NULL,
    role_id uuid DEFAULT '4b16aead-2cf2-4311-bee7-1ef97f6ed4b6'::uuid,
    country_id uuid,
    office_id uuid,
    is_temp_password boolean DEFAULT true,
    birth_date date,
    contract_type character varying(20) DEFAULT 'EMPLOYEE'::character varying NOT NULL,
    CONSTRAINT users_contract_type_check CHECK (((contract_type)::text = ANY (ARRAY[('EMPLOYEE'::character varying)::text, ('CONSULTANT'::character varying)::text])))
);


ALTER TABLE public.users OWNER TO postgres;

--
-- TOC entry 5156 (class 0 OID 18821)
-- Dependencies: 219
-- Data for Name: balances; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.balances (id, user_id, time_off_type_id, year, balance, used, expires_at, pending) FROM stdin;
77609ac7-be27-44f1-9b78-38807196d3b2	f45c8aeb-8096-4fe9-8e32-14c21b924623	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	28	0	2026-10-02	0
8e4e8069-d37e-41ba-86b3-5292fe9263b9	f45c8aeb-8096-4fe9-8e32-14c21b924623	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-10-02	0
a39f368c-5311-436d-a3ea-ba9a2a6d444f	f45c8aeb-8096-4fe9-8e32-14c21b924623	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-10-02	0
ebb2502c-f9a1-45c3-95c6-d6bce0725f0b	f45c8aeb-8096-4fe9-8e32-14c21b924623	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-10-02	0
aa321454-78fb-4fa2-bc5f-64ceed627135	f45c8aeb-8096-4fe9-8e32-14c21b924623	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-10-02	0
87019e97-3512-40bd-adeb-d1a60945723a	7b65060f-a52d-4c01-966b-acb5e351622c	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	18	0	2026-07-25	0
92b07673-6606-483c-a0a4-adee90a104b9	7b65060f-a52d-4c01-966b-acb5e351622c	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-07-25	0
3065895e-01bb-4208-b742-d1ff12dc1e24	7b65060f-a52d-4c01-966b-acb5e351622c	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-07-25	0
6551f8e6-4b78-4ae3-afbc-3829b9beedc1	7b65060f-a52d-4c01-966b-acb5e351622c	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-07-25	0
bcd8bb00-83ba-4427-abb7-688ee4f91d74	7b65060f-a52d-4c01-966b-acb5e351622c	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-07-25	0
f757d39f-4f1f-4225-8a2d-5e3289c12d5a	1a344822-7ec2-43df-90c9-2ffbed561c96	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	20	0	2025-12-18	0
f125530a-fe74-4d4d-a88e-25127012409a	1a344822-7ec2-43df-90c9-2ffbed561c96	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2025-12-18	0
6b6ec081-cd7f-43e1-a955-653f05930e0f	1a344822-7ec2-43df-90c9-2ffbed561c96	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2025-12-18	0
85aae4a2-5a04-4af3-87e5-5b4a11e38728	1a344822-7ec2-43df-90c9-2ffbed561c96	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2025-12-18	0
59d5448b-8f49-46a4-b593-8efd120c839d	1a344822-7ec2-43df-90c9-2ffbed561c96	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2025-12-18	0
d74d4648-9b5d-4900-9653-6b3a825c9fbe	fd4fa596-b191-4171-998e-4d2a91f83d7b	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	26	0	2026-06-05	0
ca6acfb2-6c6c-4ed9-b448-f9cdf944fef7	fd4fa596-b191-4171-998e-4d2a91f83d7b	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-06-05	0
f423c7dd-b034-4aae-b2e0-2a38fd192b32	fd4fa596-b191-4171-998e-4d2a91f83d7b	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-06-05	0
97df2cd2-b3c3-4f6f-8eac-e10bf542903e	fd4fa596-b191-4171-998e-4d2a91f83d7b	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-06-05	0
25985bec-eddb-46b1-92e7-b977e67d9322	fd4fa596-b191-4171-998e-4d2a91f83d7b	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-06-05	0
d13043ae-06a8-4a78-9a83-d135f30b4e85	91cffa59-3f67-48c3-a859-e831c19cc8aa	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	28	0	2026-05-21	0
3efea7eb-b532-4b1f-b13d-161abd801690	91cffa59-3f67-48c3-a859-e831c19cc8aa	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-05-21	0
fb09578f-0ebb-4f3c-808f-69d0f03a3d0a	91cffa59-3f67-48c3-a859-e831c19cc8aa	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-05-21	0
70eb4ea5-b293-4497-88b9-30218061eb32	91cffa59-3f67-48c3-a859-e831c19cc8aa	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-05-21	0
2aa24129-1d31-49a8-bcaf-b0107c7679f2	91cffa59-3f67-48c3-a859-e831c19cc8aa	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-05-21	0
3baec527-4d25-43e5-827a-c15296cc586a	92fd4253-eb15-449b-b335-131bd9c01b1f	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	20	0	2026-01-04	0
39ec9123-c58c-4c55-8497-74705788a1d5	92fd4253-eb15-449b-b335-131bd9c01b1f	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-01-04	0
83f47b7a-a606-44c0-a207-b4e9c686562a	92fd4253-eb15-449b-b335-131bd9c01b1f	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-01-04	0
3c80bdaa-ff71-40ad-a45d-957a1e687d8f	92fd4253-eb15-449b-b335-131bd9c01b1f	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-01-04	0
32c8fd53-d068-4e47-a710-564efdffda52	92fd4253-eb15-449b-b335-131bd9c01b1f	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-01-04	0
7ae0d3f8-b728-4c1a-87c8-1d24166faa77	b0c62a5f-a9de-4029-b10e-7a74fde8804c	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	20	0	2026-10-25	0
964d502b-d65a-4187-bf19-f5c89a8e5910	b0c62a5f-a9de-4029-b10e-7a74fde8804c	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-10-25	0
781719f7-8ab1-465c-bc06-336c315fb39b	b0c62a5f-a9de-4029-b10e-7a74fde8804c	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-10-25	0
25a13e24-1cc4-4b0c-9fb5-da3a0b6c11ba	b0c62a5f-a9de-4029-b10e-7a74fde8804c	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-10-25	0
879f1e5a-1fd2-40d3-989f-ccb739a38b22	b0c62a5f-a9de-4029-b10e-7a74fde8804c	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-10-25	0
8364ab20-d3b3-4299-a991-5e93aa707171	dc740a20-08c0-4309-8f70-102614afbbd1	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	18	0	2026-09-03	0
485ad0f1-6b29-4110-8679-a3de339c20b4	dc740a20-08c0-4309-8f70-102614afbbd1	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-09-03	0
9a33411a-a68f-46f9-bf79-2050492d29a8	dc740a20-08c0-4309-8f70-102614afbbd1	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-09-03	0
e8ba92ba-9bc3-4de2-8c78-cf3add834d69	dc740a20-08c0-4309-8f70-102614afbbd1	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-09-03	0
109d15e0-6e35-4c03-8249-47323b98032f	dc740a20-08c0-4309-8f70-102614afbbd1	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-09-03	0
b1e6274e-c864-4836-920a-d319434da60b	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	36	0	2026-03-07	0
33cd1563-513a-407e-8ce8-d66385760f7c	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-03-07	0
c6fffd9c-2177-4009-b903-4b2d92957530	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-03-07	0
bfacd429-4433-4b1f-bde7-5706a1c519fd	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-03-07	0
714eb63e-1c05-419a-8581-88158fca08ed	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-03-07	0
d65fac20-638f-4205-919b-bb55a33e53a0	aed81c0c-b245-44e5-8eae-96c9d59a7b39	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	30	0	2026-07-05	0
8aad14f9-29cd-42b7-9f0b-7de263144ecb	aed81c0c-b245-44e5-8eae-96c9d59a7b39	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-07-05	0
cb03d130-c6e7-416f-8113-258b242daeb4	aed81c0c-b245-44e5-8eae-96c9d59a7b39	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-07-05	0
eac1fa1b-ac0a-4601-8894-e9a692473a24	aed81c0c-b245-44e5-8eae-96c9d59a7b39	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-07-05	0
f4461db5-252b-4eda-b5b0-6b1f8bce7f1f	aed81c0c-b245-44e5-8eae-96c9d59a7b39	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-07-05	0
9d54c814-2bb9-4c3b-a0ef-6a157eb2537f	1ead4b3e-b9c8-435a-bb25-22f598405895	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	20	0	2026-07-13	0
925bb4c3-5115-4212-86bb-2ad49863df94	1ead4b3e-b9c8-435a-bb25-22f598405895	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-07-13	0
c47d2a98-7aea-49fe-ab49-8a882185a7b1	1ead4b3e-b9c8-435a-bb25-22f598405895	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-07-13	0
52bf337e-7732-4233-afbb-7dfc7b30d066	1ead4b3e-b9c8-435a-bb25-22f598405895	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-07-13	0
f2fb88a5-b6b2-45e7-a077-e1600fd90aec	1ead4b3e-b9c8-435a-bb25-22f598405895	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-07-13	0
1d85e05f-750f-441d-b491-f05b3934a17d	073aa1fc-d43b-467b-a20f-1c731b4ced50	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	30	0	2026-04-30	0
5c6cfe57-a537-4ed9-9c07-8b1447f36bc6	073aa1fc-d43b-467b-a20f-1c731b4ced50	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-04-30	0
dd78d2ae-4e34-430a-b5c9-c900fa385509	073aa1fc-d43b-467b-a20f-1c731b4ced50	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-04-30	0
82681b72-1615-4e36-b38e-c45019e6b612	073aa1fc-d43b-467b-a20f-1c731b4ced50	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-04-30	0
35d6dfe0-2942-40c6-91fc-4e2250e9cd91	073aa1fc-d43b-467b-a20f-1c731b4ced50	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-04-30	0
694005fa-9261-4384-9da5-dd5154d617a0	52548de8-bd98-4c28-b190-8644ca081673	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	20	0	2026-08-23	0
69194322-151e-47b9-b25b-ec54c91be429	52548de8-bd98-4c28-b190-8644ca081673	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-08-23	0
e6a9850d-07b0-4d69-bff3-83ad302a9e51	52548de8-bd98-4c28-b190-8644ca081673	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-08-23	0
a82c3b5c-4b05-47b0-a384-4650ec0533b2	52548de8-bd98-4c28-b190-8644ca081673	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-08-23	0
b7d5227d-3dc3-4e06-8f91-c350203d4fee	52548de8-bd98-4c28-b190-8644ca081673	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-08-23	0
ccb63d5e-e36c-4443-add9-1f5f18c21edf	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	20	0	2026-02-04	0
2c2a1ad2-2c93-4fb4-968f-b83152923064	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-02-04	0
3285eaeb-650f-4914-86f6-62fdcbb1b6c0	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-02-04	0
42c0fab1-a439-4540-aab2-adebf3a6755e	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-02-04	0
8f008b70-57b6-448c-972b-6ace631ae168	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-02-04	0
b5448779-82d9-4710-88b8-a5f84c4670be	7411f582-b666-4ace-93cf-6eea022e350b	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	32	0	2026-02-19	0
ae12f130-f064-4b2e-9512-c85644a9c58a	7411f582-b666-4ace-93cf-6eea022e350b	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-02-19	0
9d354018-777e-48d1-baed-10cdb7ed283c	7411f582-b666-4ace-93cf-6eea022e350b	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-02-19	0
1ff5a848-93a8-4f1a-a61c-084a5884d13b	7411f582-b666-4ace-93cf-6eea022e350b	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-02-19	0
3bf1f3ea-0e71-47f7-8dd5-123d3d9ac04d	7411f582-b666-4ace-93cf-6eea022e350b	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-02-19	0
42dbc269-3f7f-46ce-bde3-59562f68a338	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	40	0	2026-07-10	0
2f448b5f-32b0-4685-957e-7049bca0bae7	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-07-10	0
96cea526-d97b-41f6-a166-10230d529c66	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-07-10	0
558a3442-ea13-4cb5-9201-7e5228ae79c8	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-07-10	0
cb4fde5f-4f3b-423e-af93-4e9e3333ced5	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-07-10	0
21d083e6-97f9-4257-8d7f-89bd96bf4bb5	b146db6b-7241-4523-bfbf-8f63a7c3a794	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	34	0	2026-09-15	0
8d95478d-99db-4dc2-85c5-85882766b901	b146db6b-7241-4523-bfbf-8f63a7c3a794	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-09-15	0
d08a562c-3d12-4db9-a5ab-4b88c28b6837	b146db6b-7241-4523-bfbf-8f63a7c3a794	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-09-15	0
e7ab1ea3-7d3c-43d7-ac0f-1ca24d05433f	b146db6b-7241-4523-bfbf-8f63a7c3a794	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-09-15	0
c658c0af-56f2-4bc9-903d-4bb197c4446c	b146db6b-7241-4523-bfbf-8f63a7c3a794	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-09-15	0
8361d70d-e3af-459d-905d-c1e982fb5586	d468ab90-d8d5-47ad-82ab-d8e550998496	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	34	0	2026-01-27	0
33f3ca3f-354f-4125-9714-26f195c96be5	d468ab90-d8d5-47ad-82ab-d8e550998496	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-01-27	0
47bc71ba-b39d-4f9b-bb6f-2da0e921c80d	d468ab90-d8d5-47ad-82ab-d8e550998496	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-01-27	0
0c1fa580-188e-4805-8bcb-c7bdab6804b7	d468ab90-d8d5-47ad-82ab-d8e550998496	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-01-27	0
ab151128-4fff-4a85-9111-2f4f5db0aa3d	d468ab90-d8d5-47ad-82ab-d8e550998496	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-01-27	0
50603cd2-942b-4793-af9a-c7ee9a5b7bfe	0287b156-cc31-4a72-892d-8901194cd835	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	38	0	2026-05-12	0
8c922db0-9eaa-4fdf-b37b-f17c77be857e	0287b156-cc31-4a72-892d-8901194cd835	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-05-12	0
ac5df08c-9607-4fb3-a52c-fcd343fcd543	0287b156-cc31-4a72-892d-8901194cd835	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-05-12	0
d2de4749-e78d-40ac-8a44-9ead041167f2	0287b156-cc31-4a72-892d-8901194cd835	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-05-12	0
7f4cc124-6c3d-4512-b649-8c38687eb475	0287b156-cc31-4a72-892d-8901194cd835	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-05-12	0
c8a25c52-eaba-466b-8a3b-68c3ca308c65	bfc24820-93d6-4b3a-8cc5-3199db9c4946	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	18	0	2025-11-08	0
da076f8d-6d57-419d-91cf-03791ad00ec7	bfc24820-93d6-4b3a-8cc5-3199db9c4946	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2025-11-08	0
4c6f409b-d8e4-451e-9d5c-73aeb24f50bd	bfc24820-93d6-4b3a-8cc5-3199db9c4946	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2025-11-08	0
b7bcb898-4ae0-45e3-95ef-50e6caa7e769	bfc24820-93d6-4b3a-8cc5-3199db9c4946	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2025-11-08	0
e95ba897-8210-4a00-8077-d0cbbbf92eb9	bfc24820-93d6-4b3a-8cc5-3199db9c4946	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2025-11-08	0
c9750cc9-9c28-4e83-8519-891119300fb1	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	14	0	2026-08-30	0
7c629b32-c51d-4a0f-8fa2-7acdff1a1295	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-08-30	0
6f709eca-c74e-4035-bff7-245c3a273c4d	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-08-30	0
41cbbc1f-fb0d-4f2e-ab2d-fce504498016	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-08-30	0
d4744c15-2d4c-4c16-8fde-25493c97e33d	0f0acf51-75e3-4cc8-8708-68338f128056	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	26	0	2026-08-28	0
b4763e97-c88b-4c70-8fe7-125c75a5629f	0f0acf51-75e3-4cc8-8708-68338f128056	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-08-28	0
8495d1ce-abce-437f-8d14-67094ff80f93	0f0acf51-75e3-4cc8-8708-68338f128056	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-08-28	0
32770695-68c1-4771-a573-0e4e3b73b917	0f0acf51-75e3-4cc8-8708-68338f128056	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-08-28	0
65dfcb24-2e49-4ffc-8610-3596815c9d43	0f0acf51-75e3-4cc8-8708-68338f128056	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-08-28	0
bfb3dfaa-d28a-4827-8d09-10d267f3f24e	63d1de38-c149-4d7f-9530-0150c64a7ba2	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	12	0	2026-08-18	0
ee07503f-5be1-47bc-9ae5-45eb5399be2d	63d1de38-c149-4d7f-9530-0150c64a7ba2	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-08-18	0
c9d0a958-45b8-4331-9f3f-ecc134815a10	63d1de38-c149-4d7f-9530-0150c64a7ba2	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-08-18	0
0d8e67d6-d142-4f6e-b895-1d17e0d1c1ce	63d1de38-c149-4d7f-9530-0150c64a7ba2	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-08-18	0
bd189898-32b0-41ee-becf-5869e5e5ac29	63d1de38-c149-4d7f-9530-0150c64a7ba2	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-08-18	0
96efa790-c5e9-4c13-af8a-71acb9b50ec9	867d8851-47f2-4eb8-867c-fd1254012b7b	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	30	0	2025-12-11	0
6334acfe-79b9-497f-99b3-170f61aef630	867d8851-47f2-4eb8-867c-fd1254012b7b	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2025-12-11	0
fc76541f-4611-4ddf-933a-d32f7cdc83e2	867d8851-47f2-4eb8-867c-fd1254012b7b	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2025-12-11	0
dad4e6f6-0d7e-4254-b88e-dac7b3ff99b0	867d8851-47f2-4eb8-867c-fd1254012b7b	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2025-12-11	0
f9f6f7dc-f60d-495e-b541-f8ae39a33e09	867d8851-47f2-4eb8-867c-fd1254012b7b	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2025-12-11	0
70f63a87-4b5d-48a9-92ba-7d3b2f14072a	fd5f716e-41a3-4b32-a638-bbd9f5086c69	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	18	0	2026-09-02	0
58861a62-5eb8-4dd7-a8e9-5c7c132ea082	fd5f716e-41a3-4b32-a638-bbd9f5086c69	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-09-02	0
8519581b-8ece-4368-9706-bff95b8fedba	fd5f716e-41a3-4b32-a638-bbd9f5086c69	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-09-02	0
e0bb9330-cc73-46c3-9e6f-c9d20b4f9134	fd5f716e-41a3-4b32-a638-bbd9f5086c69	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-09-02	0
b9a62589-1a49-4083-90ac-505f8c9f232b	fd5f716e-41a3-4b32-a638-bbd9f5086c69	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-09-02	0
969f7506-b50e-439f-be7d-22720e5f9137	1e2b870e-9a57-4968-9854-25b0eaf0462f	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	26	0	2026-03-29	0
71836994-08b8-45cb-b2dc-783e3b11feae	1e2b870e-9a57-4968-9854-25b0eaf0462f	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-03-29	0
81350e03-1411-400b-b1cc-5f17a794fb81	1e2b870e-9a57-4968-9854-25b0eaf0462f	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-03-29	0
70b67218-c8bc-429d-a6fc-5d77cbedfdef	1e2b870e-9a57-4968-9854-25b0eaf0462f	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-03-29	0
0ddf1b7d-f143-43e5-8e27-d26498a576f5	1e2b870e-9a57-4968-9854-25b0eaf0462f	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-03-29	0
d4f0ed3b-2b4f-429e-b342-7d73ba75f800	ab539ed0-6026-4888-b81a-21f9c28f1243	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	32	0	2026-08-12	0
c9da7069-e94d-4a88-a0bd-24588ce3ed3e	ab539ed0-6026-4888-b81a-21f9c28f1243	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-08-12	0
c66ebbb7-c25e-4c30-9af4-6720296de240	ab539ed0-6026-4888-b81a-21f9c28f1243	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-08-12	0
f860426c-a8b8-444b-8e28-cf8741089d9a	ab539ed0-6026-4888-b81a-21f9c28f1243	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-08-12	0
47dab7f0-7b86-407d-89f8-980ef63b5ed3	ab539ed0-6026-4888-b81a-21f9c28f1243	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-08-12	0
e314df04-94f3-4349-9ae2-11ee4ace45e0	152cf34b-c476-4c9b-b9b1-d52774244ed9	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	40	0	2026-01-26	0
72130db9-7ced-4659-ae46-1daad8581ad7	152cf34b-c476-4c9b-b9b1-d52774244ed9	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-01-26	0
12785dff-7ece-4b67-b996-05ece62755ca	152cf34b-c476-4c9b-b9b1-d52774244ed9	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-01-26	0
6f146dc1-3347-473a-9cba-e2f9985d964b	152cf34b-c476-4c9b-b9b1-d52774244ed9	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-01-26	0
a91c4a34-5e88-4f45-b567-c2909331775a	152cf34b-c476-4c9b-b9b1-d52774244ed9	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-01-26	0
1469f47a-17b6-4aa2-bf86-c903c33ff359	7929fc04-2187-4c75-b51e-b97691707992	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	24	0	2026-05-10	0
9aa9944d-66b6-47eb-ae4a-7f560c632cba	7929fc04-2187-4c75-b51e-b97691707992	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-05-10	0
def026bc-7201-4dcc-aa76-d05a2c2fcda2	7929fc04-2187-4c75-b51e-b97691707992	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-05-10	0
f3fe2b5f-9b5d-4161-b02d-e61bbfd85190	7929fc04-2187-4c75-b51e-b97691707992	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-05-10	0
804ab95a-abda-4a65-aa75-c873809947b0	7929fc04-2187-4c75-b51e-b97691707992	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-05-10	0
efe889ef-be3d-4192-a0e7-ee0f739f4c4c	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	36	0	2026-06-20	0
017d5ae1-7da2-4a8c-a896-7d0cc7c9954c	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-06-20	0
243c228c-325d-4dc8-9b06-473575726798	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-06-20	0
37c9c5d0-ae02-43f5-bc77-74d75c67d42b	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-06-20	0
b69f9bb1-e636-4232-8b28-0844608fc296	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-06-20	0
ae9c0031-08e6-42a0-9c33-ec437ffad73d	bdb0badf-1afd-4b9e-88bc-b032a2d12fe0	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	8	0	2025-12-31	0
328e29df-ea44-42c0-8804-33ae7d5c555f	bdb0badf-1afd-4b9e-88bc-b032a2d12fe0	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	8	0	2025-12-31	0
e217c083-eacc-4816-9f08-5f6af55f23e1	516de52e-d09f-424f-bd5d-9c6ddcb7a934	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	3	0	2025-12-31	0
a6e4dea3-4868-4f55-a133-f532e810e360	516de52e-d09f-424f-bd5d-9c6ddcb7a934	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	3	0	2025-12-31	0
558f0b3d-c476-4f43-820a-796b773d2e7f	44b61756-9dd1-4652-98d9-bb4d44ac4536	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	6	0	2025-12-31	0
5e441b38-421c-4072-b6b9-0c0141d06a92	44b61756-9dd1-4652-98d9-bb4d44ac4536	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	6	0	2025-12-31	0
2adac1d0-7a09-4c49-a2e3-0806a9df9ff4	cf4a1460-9f62-4d11-a722-fd7a2519f1c8	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	10	0	2025-12-31	0
f4a5dca3-58eb-4a25-aed5-e60fb93e02c0	cf4a1460-9f62-4d11-a722-fd7a2519f1c8	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2025-12-31	0
e674a8ad-60b4-4bc8-85b0-3ad2320cb5e9	f94b4889-ef77-4066-96f0-e71d6a25a081	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	2	0	2025-12-31	0
d1a868db-1fca-4c97-b4c7-b7a9ae5f4af7	30e7360e-aaf3-42f7-b6b0-f94bcf506ed4	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	6	0	2025-12-31	0
23453a50-76af-4b5f-8950-5fb11ee04c5b	0b645b89-ab1f-40fd-b0b2-28e3ea5d5e21	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	7	0	2025-12-31	0
0cb8e794-57fd-4a81-a004-d73c924d7c44	b7be4ae5-fdb3-49cc-99ca-d44604cb67b1	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	7	0	2025-12-31	0
cd94e303-5b2e-43ae-91fe-331baa4e72bc	b7be4ae5-fdb3-49cc-99ca-d44604cb67b1	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	7	0	2025-12-31	0
890ce17b-a0b3-4562-abfc-5348550e0850	b53b083d-0d6d-44c1-aa4e-bc1c91fdd83c	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	1	0	2025-12-31	0
4b9d0f63-bc61-4aee-aea5-c8c0151d2162	1be50aec-1d30-4eba-ba90-7881125a2851	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	7	0	2025-12-31	0
c4d4df1f-0902-429b-9656-4b86f00a6f66	1be50aec-1d30-4eba-ba90-7881125a2851	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	7	0	2025-12-31	0
0cb54d2d-2b34-49f3-9943-ca0e324f7786	eedf4ba0-c608-4aa8-9bfd-166f4681afd8	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	2	0	2025-12-31	0
c895ab43-b364-42f2-b3f4-3f272d539f36	4c241e2f-5410-4db7-90db-ea8119dcb36d	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	9	0	2025-12-31	0
312ed7a4-b19b-4c58-aad3-0a3be0b8942d	06881755-105b-4d39-81c3-1bab2cbe4b05	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	3	0	2025-12-31	0
1653fa67-ae89-4a84-915c-a528b8d93546	06881755-105b-4d39-81c3-1bab2cbe4b05	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	3	0	2025-12-31	0
552c6657-1c51-4b43-969e-48008de89fa1	dd2135ea-2bee-481d-93f8-e780fe8901ab	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	2	0	2025-12-31	0
ee7f8830-8a90-48a0-acc0-24151e9f0d22	dd2135ea-2bee-481d-93f8-e780fe8901ab	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	2	0	2025-12-31	0
795a55fc-798f-4eed-95c0-4af040f2b7ba	72638f7a-f780-4517-92f8-877185be54bc	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	8	0	2025-12-31	0
c4ef53af-8d94-4d20-9acd-f7921cedaf3e	f50de9b3-d983-4059-991c-8bb08e0c9525	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	5	0	2025-12-31	0
aff9d25b-4373-4fb5-9b1f-0ce2f3dd5b5f	f50de9b3-d983-4059-991c-8bb08e0c9525	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	5	0	2025-12-31	0
4f65ae4c-7aec-431a-92ba-374c3e749f4a	5c99aad8-ac86-486a-bb02-4d1f623c48a4	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	7	0	2025-12-31	0
dadf6613-750f-498d-927b-a9c0f8ba3d60	42191cd3-bac0-4d71-addf-185bea7ddcf7	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	10	0	2025-12-31	0
1f2a7bb9-ade0-4e36-9cb2-9181edf0b083	42191cd3-bac0-4d71-addf-185bea7ddcf7	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2025-12-31	0
54035ef9-7253-4dd9-bfe8-6d280efaf96c	e0ce3d37-a21e-4b38-a90c-080945c8efc9	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	7	0	2025-12-31	0
248d9175-d77b-4b13-b82c-2c147876d6d0	e0ce3d37-a21e-4b38-a90c-080945c8efc9	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	7	0	2025-12-31	0
9acf2098-8b00-4687-93ad-d027f9ea092e	d263f70a-2b93-4344-aa0c-20727f1b90a0	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	5	0	2025-12-31	0
150e6a18-b010-42c5-b164-9e5e8a5ac265	ec52a015-5566-4cfb-aac5-488dbc4dbada	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	7	0	2025-12-31	0
3e93a5f7-3cbf-45ca-bbca-e8b73e78a008	ec52a015-5566-4cfb-aac5-488dbc4dbada	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	7	0	2025-12-31	0
bff5018e-c8d5-4ad7-9e9d-d2317a0e15fc	7a4106fb-1e1f-472a-86a4-ecd8b5362187	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	1	0	2025-12-31	0
b4a1b913-c1be-439f-9cf5-dd002d065585	534fe8a2-a3a1-45da-bd2c-5f77787d2683	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	2	0	2025-12-31	0
d98bc624-553e-40a7-aeb6-53cb54a84f8a	534fe8a2-a3a1-45da-bd2c-5f77787d2683	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	2	0	2025-12-31	0
92bf4f04-19c2-4994-86ea-b704b994af39	3d3ed6be-5912-44ec-9ea1-42e3fd795aad	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	1	0	2025-12-31	0
bdcf8655-2089-461c-8dd0-05420d69640e	3d3ed6be-5912-44ec-9ea1-42e3fd795aad	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	1	0	2025-12-31	0
a84c8b0f-9cd3-45e1-8823-2e0570dcb058	165836d8-df82-4848-918b-4e94a7624bfe	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	10	0	2025-12-31	0
04bc5ac6-9d30-41f3-8f2d-c5b126ecd266	4c494473-d1fa-4526-a01a-8ab3b49094b5	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	1	0	2025-12-31	0
7695f6c8-46f1-451a-99e5-56ec56a6b78a	4c494473-d1fa-4526-a01a-8ab3b49094b5	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	1	0	2025-12-31	0
29ae8f90-f9c8-4095-9f2f-af07ad723241	c7038261-0c43-46ba-9548-27d36d4a0943	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	6	0	2025-12-31	0
f5e13db1-6162-44b8-b6ab-829a21f6cbc5	c7038261-0c43-46ba-9548-27d36d4a0943	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	6	0	2025-12-31	0
6bd0ff77-bd29-4d6f-8707-8b9add7c6fc0	d5c5450e-2bf9-4285-8eeb-c23b105d7ee2	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	5	0	2025-12-31	0
16e9f56c-cccd-4474-9cba-0e050332f544	d5c5450e-2bf9-4285-8eeb-c23b105d7ee2	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	5	0	2025-12-31	0
7f192b8b-4c5a-4f08-9b99-098d86f600f4	c487be02-1d06-4cdb-9916-2d9b12175c19	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	5	0	2025-12-31	0
4c8bae00-0853-41d7-81ac-243c39637f9c	c487be02-1d06-4cdb-9916-2d9b12175c19	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	5	0	2025-12-31	0
bb409921-7468-49c0-aaeb-a2d81bcd23ef	aaafb3c4-f142-4d38-bee4-360c4056abb8	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	8	0	2025-12-31	0
42bd40e2-bc59-419b-a4f0-952b75f73765	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	9	2026-08-30	0
0090eb46-32c4-46b2-a5ab-9531ac9e5ba0	c891760e-ad88-456d-8af4-31b35ea0fbd4	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
8856621e-344f-4ab4-95c2-56362f705e0f	86312021-6979-43a8-8bd3-1285254e2e20	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
41d9ba1e-91e9-4292-a196-3b24f19fce57	6f553898-6964-4680-9bdb-736e799ab4a1	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
beef389c-05ab-4735-86d1-fff2d1eac1e7	8b40c599-aaeb-40a7-b65d-56d9efb71665	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
f57b8fb5-3e49-4a54-9e9d-2618c812225c	b7995e4d-c689-4c65-978a-f8d2ae2a58ba	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
c4ccf2c2-878f-44dd-b76f-9c9300de31d6	2e34c198-cced-4282-841a-5c7402264b00	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
823437e3-82d2-4357-be6d-5c62f813f573	3a5ecba3-2cc9-4624-9ba7-372abdccf47d	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
bc7b248c-5bce-4cad-a6ca-a55e101201be	0c11eae4-071d-4db7-8bbc-e1b64b82c7ff	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
c5f67c92-c4e6-4d5f-b7bc-18e70aa3d14f	525ea0ae-471a-4068-b979-b065b9cc72c3	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
8454a789-465c-4af5-abec-c390efe26939	3b760138-7112-4d79-be82-b0adc3f26c58	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
6a2a705d-f37d-425b-b55a-3b844dd846cb	69e6ceb8-0ac3-4123-9779-3d73f61d265a	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-31	0
c5662ed0-4c04-4073-bab2-95ae38010463	848e8bd1-9eb8-4d20-9756-e5e1210cdca5	66e9f990-28ec-4834-9996-b6f8f0414597	2025	3	0	2025-12-31	0
4767e6a6-a127-4568-8588-fe57676cda2d	6c7102cd-60e7-402e-996f-c86803c9bebf	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-09-09	0
692aaa4d-c567-4aea-9572-1e2e70563612	6c7102cd-60e7-402e-996f-c86803c9bebf	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-09-09	0
d4fc9eee-033f-445d-bb68-7d1e10408385	6c7102cd-60e7-402e-996f-c86803c9bebf	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-09-09	0
b20a9efe-c751-4551-8539-1111a7904155	6c7102cd-60e7-402e-996f-c86803c9bebf	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-09-09	0
90fcbf8e-0a8c-490e-83bb-953690a7ab22	6c7102cd-60e7-402e-996f-c86803c9bebf	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	12	0	2026-09-09	6
085992ff-de4d-44b4-b6d0-41960c8b087f	a9c1afa5-07b6-490f-947e-14e78dc15938	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-10-14	0
6bb21425-b763-4f04-b56d-3d8f66ad0348	2813b69a-4169-4ac8-9f3c-d697678a499a	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-10-01	0
7cb2d9df-66a3-4382-8a84-c5e11cb6f788	f45c8aeb-8096-4fe9-8e32-14c21b924623	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-10-02	0
996ec81d-3b62-4c7a-b0be-54f0b8de97f8	7b65060f-a52d-4c01-966b-acb5e351622c	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-07-25	0
b689c89b-bbcd-4459-9479-2f62d39779e7	1a344822-7ec2-43df-90c9-2ffbed561c96	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-18	0
e195e46b-6edc-4a99-a41a-49b2d06df30d	fd4fa596-b191-4171-998e-4d2a91f83d7b	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-06-05	0
49151b6e-c538-41e9-89ef-8ca7918ca4aa	91cffa59-3f67-48c3-a859-e831c19cc8aa	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-05-21	0
ca16a0a9-2c71-4c1c-987a-a154bd4e0ee3	92fd4253-eb15-449b-b335-131bd9c01b1f	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-01-04	0
7040e373-09b4-4611-96ef-19ca9eb64bb1	b0c62a5f-a9de-4029-b10e-7a74fde8804c	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-10-25	0
c30c65a4-b54d-4518-8d97-930b1fc440b7	dc740a20-08c0-4309-8f70-102614afbbd1	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-09-03	0
859e1ef3-3662-4b5f-8c38-c40cea718208	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-03-07	0
117d75ed-4ee4-4a43-b01e-7e6c0dcaec6b	aed81c0c-b245-44e5-8eae-96c9d59a7b39	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-07-05	0
546acd97-babb-460c-b695-83b6e97842bd	1ead4b3e-b9c8-435a-bb25-22f598405895	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-07-13	0
0f80892a-8fcf-4dc9-be72-5084f06e635d	073aa1fc-d43b-467b-a20f-1c731b4ced50	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-04-30	0
8e1231be-a406-4ea7-ad4d-df15899453aa	52548de8-bd98-4c28-b190-8644ca081673	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-08-23	0
ac72f023-dade-4a3b-8f15-ad5fc7c496b9	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-02-04	0
bc5ea28c-ffe7-4b84-9721-98726fd4ed18	7411f582-b666-4ace-93cf-6eea022e350b	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-02-19	0
5cb41a50-9866-4163-a7be-3a01438886b5	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-07-10	0
854a6b49-14d0-489c-b47c-c6b24e67cfe2	b146db6b-7241-4523-bfbf-8f63a7c3a794	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-09-15	0
b71bf072-1004-4762-b425-0964a631541a	d468ab90-d8d5-47ad-82ab-d8e550998496	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-01-27	0
0764580a-7252-46c4-a0d8-8c6952ed1381	0287b156-cc31-4a72-892d-8901194cd835	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-05-12	0
27f78829-223c-4ed2-8e0f-4c77fc2041f9	bfc24820-93d6-4b3a-8cc5-3199db9c4946	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-11-08	0
f1034601-e43a-42bd-bdb9-b900bf38f20e	0f0acf51-75e3-4cc8-8708-68338f128056	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-08-28	0
c878674b-ce95-4f65-b9d0-0a12861a9dee	63d1de38-c149-4d7f-9530-0150c64a7ba2	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-08-18	0
91bc2575-4ef0-4313-88d5-5e16b5e8d344	867d8851-47f2-4eb8-867c-fd1254012b7b	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2025-12-11	0
018762a6-8f83-4303-81c0-be18d713c66e	fd5f716e-41a3-4b32-a638-bbd9f5086c69	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-09-02	0
b487cb3b-125c-49f9-b982-f3440e643351	1e2b870e-9a57-4968-9854-25b0eaf0462f	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-03-29	0
89cb30fb-638a-45af-bf9b-dce6f09be29f	ab539ed0-6026-4888-b81a-21f9c28f1243	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-08-12	0
5f7c659a-3301-4368-afaf-198aaa6c6cdc	152cf34b-c476-4c9b-b9b1-d52774244ed9	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-01-26	0
1e200e53-8384-4599-9203-84636a0cdc78	7929fc04-2187-4c75-b51e-b97691707992	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-05-10	0
312a91df-7df4-4a9d-a9b7-4311328cc6db	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-06-20	0
18e3cc97-a02d-49fa-9c36-49f6a22cf735	6c7102cd-60e7-402e-996f-c86803c9bebf	66e9f990-28ec-4834-9996-b6f8f0414597	2025	3	0	2026-09-09	0
916e771a-d2b0-4d67-b35b-0c25d749f3c7	8640bb7a-f3d5-4862-a041-d3117dab8a01	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-11-09	0
0356398b-d8b8-4384-aa29-a39546de6b5d	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	66e9f990-28ec-4834-9996-b6f8f0414597	2025	5	0	2026-08-30	0
c14904bc-5a64-4b53-8117-5c293d290436	bfc071d3-39cb-4004-a88c-d38cf598da4b	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	0	0	2026-11-09	0
eba552bf-8a03-4483-86c0-ba566ad4d60d	bfc071d3-39cb-4004-a88c-d38cf598da4b	1774e9ed-ffcb-490d-bf93-0e75da771ffe	2025	10	0	2026-11-09	0
dda2d4c8-bfa3-4551-89ec-791fdb08d8c4	bfc071d3-39cb-4004-a88c-d38cf598da4b	de3122b9-e2b2-47f1-936b-c131f050eb5f	2025	3	0	2026-11-09	0
81603c6d-e2e7-4001-9fe9-2034aa02f3a5	bfc071d3-39cb-4004-a88c-d38cf598da4b	107a49ad-1799-481b-94a1-857c2a8cf8a4	2025	90	0	2026-11-09	0
f7feffd5-5c97-491f-bcaa-00215af294a8	bfc071d3-39cb-4004-a88c-d38cf598da4b	dea1b3c4-0579-47b9-ba7e-b54467926bd9	2025	0	0	2026-11-09	0
fe72da38-9024-40a4-a964-5a7b0f61d0d9	bfc071d3-39cb-4004-a88c-d38cf598da4b	66e9f990-28ec-4834-9996-b6f8f0414597	2025	0	0	2026-11-09	0
b8bb8db9-1466-414f-901e-491a27834351	8640bb7a-f3d5-4862-a041-d3117dab8a01	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025	10	0	2026-11-09	4
\.


--
-- TOC entry 5157 (class 0 OID 18826)
-- Dependencies: 220
-- Data for Name: contract_time_off_types; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.contract_time_off_types (id, contract_type, time_off_type_id) FROM stdin;
a2574fc3-bb08-45f7-b317-817d4df4055d	EMPLOYEE	bd128e87-446e-4c6c-997a-c7a5f42276cc
46acb64c-399a-4087-988a-2d057026aeba	EMPLOYEE	dea1b3c4-0579-47b9-ba7e-b54467926bd9
cb13da82-650c-4487-9698-96246f36ef62	CONSULTANT	bd128e87-446e-4c6c-997a-c7a5f42276cc
2bdda4ba-3d6d-4a57-92ed-9b4ecde5c280	CONSULTANT	dea1b3c4-0579-47b9-ba7e-b54467926bd9
1d4cb00a-286d-447e-8647-5bcdfaf0949e	EMPLOYEE	86735906-31de-4ce2-8130-e5ba656a8077
50772171-a042-4ba2-b2ac-065c135e34f6	EMPLOYEE	107a49ad-1799-481b-94a1-857c2a8cf8a4
c3ae5efe-9731-40b0-b720-056c24596bb7	EMPLOYEE	1774e9ed-ffcb-490d-bf93-0e75da771ffe
58755b68-325d-4649-ab23-850e6791c404	EMPLOYEE	de3122b9-e2b2-47f1-936b-c131f050eb5f
\.


--
-- TOC entry 5158 (class 0 OID 18834)
-- Dependencies: 221
-- Data for Name: countries; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.countries (id, name, year_type) FROM stdin;
9d948910-fdcc-4fca-874b-5964c9895ec0	Mexico	ANNIVERSARY
20367888-6289-434f-af7c-6584777e9d64	Ecuador	CALENDAR
46b98239-6c16-49c9-9fdd-73db9532def9	Spain	CALENDAR
d109c83b-d886-41da-8ced-59877801f8dd	Argentina	ANNIVERSARY
e7a7f279-b879-4797-a097-857403f4fbd4	Uruguay	CALENDAR
\.


--
-- TOC entry 5159 (class 0 OID 18844)
-- Dependencies: 222
-- Data for Name: holidays; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.holidays (id, country_id, name, date, is_recurring, status) FROM stdin;
2f706fba-33ed-4505-a4a0-6c2e6a776b12	9d948910-fdcc-4fca-874b-5964c9895ec0	Mexican Revolution	2025-11-20	t	t
36ab785f-b0b5-41f7-ac3f-6fc88e198a08	9d948910-fdcc-4fca-874b-5964c9895ec0	Christmas	2025-12-25	t	t
73da9f6e-3058-4930-94c9-7483385b0fc9	9d948910-fdcc-4fca-874b-5964c9895ec0	New Year	2026-01-01	t	t
bba5a02a-95cf-4d30-bbc3-ff465d43e785	9d948910-fdcc-4fca-874b-5964c9895ec0	Independency	2025-09-16	t	t
f05896bd-56e0-440d-882e-81aff28daee8	9d948910-fdcc-4fca-874b-5964c9895ec0	Puebla Battle	2025-05-05	t	t
\.


--
-- TOC entry 5160 (class 0 OID 18854)
-- Dependencies: 223
-- Data for Name: offices; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.offices (id, name, country_id) FROM stdin;
91fb911b-e1d6-4169-b9c7-1acbe6aa3650	Resistencia	d109c83b-d886-41da-8ced-59877801f8dd
c83bb2bd-adb0-4f8d-9637-84cd3a44b570	Madrid	46b98239-6c16-49c9-9fdd-73db9532def9
0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	Tepatitlan	9d948910-fdcc-4fca-874b-5964c9895ec0
d31d6aa2-10a4-4784-b436-ced557196e9a	Manta	20367888-6289-434f-af7c-6584777e9d64
ef452b16-a683-414d-9231-1322833abda3	Montevideo	e7a7f279-b879-4797-a097-857403f4fbd4
470e8f62-1136-4bb8-924d-2a613c2183e8	Queretaro	9d948910-fdcc-4fca-874b-5964c9895ec0
da3f8206-d84d-449a-a0f2-61a6e604f819	Quito	20367888-6289-434f-af7c-6584777e9d64
3d158f59-39a6-49dd-89cd-e62982b84a1c	Valencia	46b98239-6c16-49c9-9fdd-73db9532def9
bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	Buenos Aires	d109c83b-d886-41da-8ced-59877801f8dd
\.


--
-- TOC entry 5161 (class 0 OID 18862)
-- Dependencies: 224
-- Data for Name: policies; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.policies (id, time_off_type_id, country_id, name, contract_type) FROM stdin;
31762062-16b0-4877-abc4-88681c51fe31	bd128e87-446e-4c6c-997a-c7a5f42276cc	9d948910-fdcc-4fca-874b-5964c9895ec0	Vacations	EMPLOYEE
3f2107c5-873c-437f-8e52-b5fa918adef9	1774e9ed-ffcb-490d-bf93-0e75da771ffe	9d948910-fdcc-4fca-874b-5964c9895ec0	Bereavements	EMPLOYEE
24cb0e70-ebfb-4386-b3b6-378250a8e7f8	de3122b9-e2b2-47f1-936b-c131f050eb5f	9d948910-fdcc-4fca-874b-5964c9895ec0	Marriages	EMPLOYEE
077a8866-4aa4-4854-9bd0-0dccda5bff47	107a49ad-1799-481b-94a1-857c2a8cf8a4	9d948910-fdcc-4fca-874b-5964c9895ec0	Maternity/Paternity	EMPLOYEE
1a67f042-c6e1-4618-aca3-412f7564b556	dea1b3c4-0579-47b9-ba7e-b54467926bd9	9d948910-fdcc-4fca-874b-5964c9895ec0	Unpaids	EMPLOYEE
255610f2-7838-4430-8902-ce233ff9b054	bd128e87-446e-4c6c-997a-c7a5f42276cc	9d948910-fdcc-4fca-874b-5964c9895ec0	Vacations	CONSULTANT
850aa7e9-c90e-4dcc-934f-dae67cf59728	dea1b3c4-0579-47b9-ba7e-b54467926bd9	9d948910-fdcc-4fca-874b-5964c9895ec0	Unpaids	CONSULTANT
3baab103-5147-4953-a986-ec6eb7d0e6e5	bd128e87-446e-4c6c-997a-c7a5f42276cc	20367888-6289-434f-af7c-6584777e9d64	Vacations	EMPLOYEE
f9e0bb3e-2ad9-493f-a01f-64940cb3ea36	86735906-31de-4ce2-8130-e5ba656a8077	20367888-6289-434f-af7c-6584777e9d64	Sick Leaves	EMPLOYEE
1525121b-af65-4d31-b9f6-67995756a3e2	1774e9ed-ffcb-490d-bf93-0e75da771ffe	20367888-6289-434f-af7c-6584777e9d64	Bereavement	EMPLOYEE
a2ce6c6d-9d6e-4b0d-b7f0-5c9e2411c41f	bd128e87-446e-4c6c-997a-c7a5f42276cc	20367888-6289-434f-af7c-6584777e9d64	Vacations 	CONSULTANT
6307dfb0-8ad5-466c-bdbc-5c3a60506bf4	66e9f990-28ec-4834-9996-b6f8f0414597	e7a7f279-b879-4797-a097-857403f4fbd4	Uruguay - EMPLOYEE - Additional Days	EMPLOYEE
976f925c-c38e-4f3d-8551-e426b0cb4024	66e9f990-28ec-4834-9996-b6f8f0414597	9d948910-fdcc-4fca-874b-5964c9895ec0	Mexico - EMPLOYEE - Additional Days	EMPLOYEE
7b73f2ea-9584-4bcb-bfb6-e3cd423cfa87	86735906-31de-4ce2-8130-e5ba656a8077	9d948910-fdcc-4fca-874b-5964c9895ec0	Sick Leaves	EMPLOYEE
\.


--
-- TOC entry 5162 (class 0 OID 18870)
-- Dependencies: 225
-- Data for Name: policy_rules; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.policy_rules (id, policy_id, rule_value, rule_type_id) FROM stdin;
eb443da8-f91e-4783-953d-5af054bebd43	31762062-16b0-4877-abc4-88681c51fe31	15	ebbc5894-722d-47ac-b589-6997e465f085
25477222-49a0-4df1-8966-182ca38ebb73	31762062-16b0-4877-abc4-88681c51fe31	12	5904f870-fba8-43bc-a1ed-b710526a2e2d
11fd6f2a-59da-4ef9-b99f-a128a426d74a	31762062-16b0-4877-abc4-88681c51fe31	12	078f24fe-bb55-4229-9520-1c504805559e
753ae940-ae1d-4df2-b096-a17c254b4aa3	31762062-16b0-4877-abc4-88681c51fe31	15	d16920f6-5eee-4439-9b6f-bae2ffdc264e
b63c90e0-7fd2-4e0e-a472-406afad6204f	31762062-16b0-4877-abc4-88681c51fe31	2	7fd7b2f8-0b9a-42e8-a7f8-f5c0d8e719c4
d32e7c86-571b-4c96-b931-41da87b29cdc	3f2107c5-873c-437f-8e52-b5fa918adef9	5	068cc9b9-6cb6-422e-abd6-57ff410e6a4f
92a8ed4b-42d9-4bc7-9a52-31bf3963744d	3f2107c5-873c-437f-8e52-b5fa918adef9	10	e7c87028-858e-41e0-a872-67fa6348ce8a
66de5cb1-081f-4da6-82fb-ce22150a060c	3f2107c5-873c-437f-8e52-b5fa918adef9	0	24922cee-f529-4d2b-aacb-b7a33d5741c4
d23c92f3-1e6e-4952-9e63-0bf39faf9dd5	24cb0e70-ebfb-4386-b3b6-378250a8e7f8	3	fc0155ac-3bf3-4e71-9ca8-c4c35ca097a5
091cdb90-cf73-4d18-beb4-5988a96b734e	24cb0e70-ebfb-4386-b3b6-378250a8e7f8	3	5c52e64a-029d-4540-b18e-933cb36d5dbf
9a4de616-17eb-4291-ad82-d7adddef167e	24cb0e70-ebfb-4386-b3b6-378250a8e7f8	15	cedafc8b-5968-4996-9d3d-41b94f8638c7
cb972b4a-cfd6-4eed-a3c5-eadeba0c12ae	077a8866-4aa4-4854-9bd0-0dccda5bff47	90	959b1033-f1fd-4934-9922-9b784fbc52e1
cd9df4a8-380f-4cf8-8258-1a46a8b02e2b	077a8866-4aa4-4854-9bd0-0dccda5bff47	90	1d2a23f9-060c-4106-97f3-b60dd0c3c3e4
154dd03f-f363-42fe-8137-9785bef49afb	077a8866-4aa4-4854-9bd0-0dccda5bff47	15	bbd7bced-8e19-4f18-9713-c3e9a5e9c7f4
f5b70aaa-d9e3-4423-8710-7c5cfc1da7ec	1a67f042-c6e1-4618-aca3-412f7564b556	5	21c487f4-bd36-4708-93d8-ce3682a99c9c
01476bd5-16d2-44c8-94bb-2b2d871bfc2f	1a67f042-c6e1-4618-aca3-412f7564b556	15	0e21a134-def0-4846-b12c-748d0cffbd37
26f6aefa-3d00-44b1-92e6-c8407d484a5a	255610f2-7838-4430-8902-ce233ff9b054	10	ebbc5894-722d-47ac-b589-6997e465f085
92b1c19a-7f66-42f5-8557-cf0306dbcb9c	255610f2-7838-4430-8902-ce233ff9b054	10	5904f870-fba8-43bc-a1ed-b710526a2e2d
4ad6918f-38eb-43aa-959f-34092c1ed261	255610f2-7838-4430-8902-ce233ff9b054	0	078f24fe-bb55-4229-9520-1c504805559e
d0cfbe92-bd6e-40cd-8a05-2639e42da655	255610f2-7838-4430-8902-ce233ff9b054	15	d16920f6-5eee-4439-9b6f-bae2ffdc264e
a594f0e6-2685-4f01-94bb-84b7bff4c86d	255610f2-7838-4430-8902-ce233ff9b054	0	7fd7b2f8-0b9a-42e8-a7f8-f5c0d8e719c4
2162eca5-6365-4bcd-8bea-9beb3e05070b	850aa7e9-c90e-4dcc-934f-dae67cf59728	5	21c487f4-bd36-4708-93d8-ce3682a99c9c
73bdf39f-80c1-4894-a11b-bbe133ba9f3b	850aa7e9-c90e-4dcc-934f-dae67cf59728	15	0e21a134-def0-4846-b12c-748d0cffbd37
1d4f359d-457e-4995-84ad-8214ad4e4b13	3baab103-5147-4953-a986-ec6eb7d0e6e5	10	ebbc5894-722d-47ac-b589-6997e465f085
6908fece-fac8-4882-bcc6-fe707cecf92a	3baab103-5147-4953-a986-ec6eb7d0e6e5	10	5904f870-fba8-43bc-a1ed-b710526a2e2d
f6c41fc9-151b-4093-a3f6-010937316d09	3baab103-5147-4953-a986-ec6eb7d0e6e5	15	d16920f6-5eee-4439-9b6f-bae2ffdc264e
cb5f04b7-52c2-4e7f-8dc4-f668d296a8ef	f9e0bb3e-2ad9-493f-a01f-64940cb3ea36	10	ab26bba9-75ff-4d4e-8033-5b5bf6801b08
43c3b3d3-7cd6-4277-a108-2134807407aa	f9e0bb3e-2ad9-493f-a01f-64940cb3ea36	1	3d1eeed5-2161-4462-84cd-5e88948cfd79
eeee52f1-c9d9-461d-bdf7-4bb06b760717	1525121b-af65-4d31-b9f6-67995756a3e2	5	068cc9b9-6cb6-422e-abd6-57ff410e6a4f
e15aba54-f96b-4f33-8cb5-43743ca21970	1525121b-af65-4d31-b9f6-67995756a3e2	10	e7c87028-858e-41e0-a872-67fa6348ce8a
a034042c-d569-4903-be35-eecd492f909e	1525121b-af65-4d31-b9f6-67995756a3e2	0	24922cee-f529-4d2b-aacb-b7a33d5741c4
816a21d4-f8c0-43d4-a53a-17290eae3e0e	a2ce6c6d-9d6e-4b0d-b7f0-5c9e2411c41f	10	ebbc5894-722d-47ac-b589-6997e465f085
9e5407ad-c774-4b09-b058-0b1a1828ecbb	a2ce6c6d-9d6e-4b0d-b7f0-5c9e2411c41f	10	5904f870-fba8-43bc-a1ed-b710526a2e2d
26230f5f-c26d-4ab1-8abc-f29980f4fba8	a2ce6c6d-9d6e-4b0d-b7f0-5c9e2411c41f	15	d16920f6-5eee-4439-9b6f-bae2ffdc264e
c393900e-2197-4859-bf3e-6da6caccede3	6307dfb0-8ad5-466c-bdbc-5c3a60506bf4	15	f84f6f54-2ae8-44d4-b2a9-180a3fd74e71
3a16b211-4eb2-418e-b8c4-b15c753130e6	976f925c-c38e-4f3d-8551-e426b0cb4024	15	f84f6f54-2ae8-44d4-b2a9-180a3fd74e71
\.


--
-- TOC entry 5163 (class 0 OID 18876)
-- Dependencies: 226
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.roles (id, name, description) FROM stdin;
841e2d53-3dff-4adb-b28b-a36739b01339	office	Office
4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	employee	Employee
c775a5ca-8343-4e74-bb09-15e88c8d24cb	admin	Administrator
\.


--
-- TOC entry 5164 (class 0 OID 18884)
-- Dependencies: 227
-- Data for Name: rule_types; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.rule_types (id, time_off_type_id, name, description, default_value, active) FROM stdin;
d16920f6-5eee-4439-9b6f-bae2ffdc264e	bd128e87-446e-4c6c-997a-c7a5f42276cc	Minimum notice days	Minimum days required in advance to request vacation	15	t
ebbc5894-722d-47ac-b589-6997e465f085	bd128e87-446e-4c6c-997a-c7a5f42276cc	Max consecutive days	Maximum consecutive vacation days per request	15	t
5904f870-fba8-43bc-a1ed-b710526a2e2d	bd128e87-446e-4c6c-997a-c7a5f42276cc	Max days per year	Maximum vacation days allowed per year	30	t
078f24fe-bb55-4229-9520-1c504805559e	bd128e87-446e-4c6c-997a-c7a5f42276cc	Min seniority (months)	Minimum seniority required (in months) to be eligible for vacation — only for anniversary-based schemes	12	t
0e21a134-def0-4846-b12c-748d0cffbd37	dea1b3c4-0579-47b9-ba7e-b54467926bd9	Minimum notice days	Minimum days required in advance to request unpaid leave	15	t
21c487f4-bd36-4708-93d8-ce3682a99c9c	dea1b3c4-0579-47b9-ba7e-b54467926bd9	Max consecutive days	Maximum consecutive unpaid leave days per request	5	t
3d1eeed5-2161-4462-84cd-5e88948cfd79	86735906-31de-4ce2-8130-e5ba656a8077	Minimum notice days	Minimum days required in advance to report sick leave (where applicable)	15	t
ab26bba9-75ff-4d4e-8033-5b5bf6801b08	86735906-31de-4ce2-8130-e5ba656a8077	Max days per year	Maximum sick leave days allowed per year	10	t
bbd7bced-8e19-4f18-9713-c3e9a5e9c7f4	107a49ad-1799-481b-94a1-857c2a8cf8a4	Minimum notice days	Minimum days required in advance to request maternity/paternity leave	15	t
959b1033-f1fd-4934-9922-9b784fbc52e1	107a49ad-1799-481b-94a1-857c2a8cf8a4	Max consecutive days	Maximum consecutive days allowed per maternity/paternity leave	90	t
1d2a23f9-060c-4106-97f3-b60dd0c3c3e4	107a49ad-1799-481b-94a1-857c2a8cf8a4	Max days per year	Maximum maternity/paternity leave days allowed per year	90	t
24922cee-f529-4d2b-aacb-b7a33d5741c4	1774e9ed-ffcb-490d-bf93-0e75da771ffe	Minimum notice days	Minimum days required in advance to request bereavement leave (where possible)	15	t
068cc9b9-6cb6-422e-abd6-57ff410e6a4f	1774e9ed-ffcb-490d-bf93-0e75da771ffe	Max consecutive days	Maximum consecutive bereavement leave days per request	5	t
e7c87028-858e-41e0-a872-67fa6348ce8a	1774e9ed-ffcb-490d-bf93-0e75da771ffe	Max days per year	Maximum bereavement leave days per year	5	t
cedafc8b-5968-4996-9d3d-41b94f8638c7	de3122b9-e2b2-47f1-936b-c131f050eb5f	Minimum notice days	Minimum days required in advance to request marriage leave	15	t
fc0155ac-3bf3-4e71-9ca8-c4c35ca097a5	de3122b9-e2b2-47f1-936b-c131f050eb5f	Max consecutive days	Maximum consecutive marriage leave days per request	3	t
5c52e64a-029d-4540-b18e-933cb36d5dbf	de3122b9-e2b2-47f1-936b-c131f050eb5f	Max days per year	Maximum marriage leave days per year	5	t
7fd7b2f8-0b9a-42e8-a7f8-f5c0d8e719c4	bd128e87-446e-4c6c-997a-c7a5f42276cc	Vacation increase per year	Number of additional vacation days added per anniversary year after the first one (for anniversary-based schemes).	2	t
f84f6f54-2ae8-44d4-b2a9-180a3fd74e71	66e9f990-28ec-4834-9996-b6f8f0414597	Minimum notice days	Minimum days required in advance to request vacation	15	t
\.


--
-- TOC entry 5165 (class 0 OID 18894)
-- Dependencies: 228
-- Data for Name: time_off_requests; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.time_off_requests (id, user_id, time_off_type_id, start_date, end_date, total_days, status, client_approval, office_id, request_date, reason, is_holiday_request, user_holiday_id) FROM stdin;
abfec3eb-2622-44e7-adc7-f500edab5636	6c7102cd-60e7-402e-996f-c86803c9bebf	86735906-31de-4ce2-8130-e5ba656a8077	2025-11-11	2025-11-11	1	approved	/uploads/1762795805973-935472471.jpg	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	2025-11-10	Stomachache	f	\N
f6ba29af-48f9-40c2-9a8a-dc82979887fb	6c7102cd-60e7-402e-996f-c86803c9bebf	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025-12-03	2025-12-10	6	requested	/uploads/1762798452468-913851343.jpg	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	2025-11-10		f	\N
ed62ecdd-a186-4a0b-84dd-bb71bce7cf7a	6c7102cd-60e7-402e-996f-c86803c9bebf	\N	2025-11-12	2025-11-12	1	denied	/uploads/1762798869061-788190148.jpg	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	2025-11-10	\N	t	61a82f56-a8e1-49ef-b6a8-2d1b36d95224
0fe73084-0961-4d43-89ca-f7a942210ea1	8640bb7a-f3d5-4862-a041-d3117dab8a01	bd128e87-446e-4c6c-997a-c7a5f42276cc	2025-12-01	2025-12-04	4	in_review	/uploads/1762805504494-874627829.jpg	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	2025-11-10		f	\N
\.


--
-- TOC entry 5166 (class 0 OID 18903)
-- Dependencies: 229
-- Data for Name: time_off_types; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.time_off_types (id, name, description, impacts_balance, is_paid) FROM stdin;
bd128e87-446e-4c6c-997a-c7a5f42276cc	Vacations	Days according to local country law. Automatic annual balance (based on company start date). Accumulation and expiration per regulations.	t	t
dea1b3c4-0579-47b9-ba7e-b54467926bd9	Unpaid Leave	Requires managerial + client approval. No balance impact.	f	f
86735906-31de-4ce2-8130-e5ba656a8077	Sick Leave	Paid leave for illness or medical reasons.	t	t
107a49ad-1799-481b-94a1-857c2a8cf8a4	Maternity / Paternity Leave	Paid leave for maternity or paternity according to local law.	t	t
1774e9ed-ffcb-490d-bf93-0e75da771ffe	Bereavement Leave	Paid leave for family bereavement.	t	t
de3122b9-e2b2-47f1-936b-c131f050eb5f	Marriage Leave	Paid leave for marriage event.	t	t
66e9f990-28ec-4834-9996-b6f8f0414597	Additional Days	Extra paid leave days granted under special circumstances.	f	t
\.


--
-- TOC entry 5167 (class 0 OID 18913)
-- Dependencies: 230
-- Data for Name: user_holidays; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.user_holidays (id, user_id, holiday_id, name, date, year, is_birthday, is_custom, original_date, is_recurring, status) FROM stdin;
e05b9638-d78a-4f23-9d97-f7384c1c0dba	a9c1afa5-07b6-490f-947e-14e78dc15938	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
61c36875-aa3b-4378-9180-d94809e18926	a9c1afa5-07b6-490f-947e-14e78dc15938	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
3cf856f7-3da4-48d8-a3b9-2cf5d538c2cf	a9c1afa5-07b6-490f-947e-14e78dc15938	\N	e	2025-12-25	2025	f	f	\N	t	t
f8fa7c99-0e9a-4d76-ad19-7e5d23378457	a9c1afa5-07b6-490f-947e-14e78dc15938	\N	a	2025-12-25	2025	f	f	\N	t	f
86710144-b15f-4ed2-803b-428da6d4e3e0	a9c1afa5-07b6-490f-947e-14e78dc15938	\N	a	2025-12-25	2025	f	f	\N	t	f
edc5a2be-0b3b-4603-8359-9f16a9b5d0d1	a9c1afa5-07b6-490f-947e-14e78dc15938	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2026-01-01	2026	f	f	\N	t	t
9df9bd09-ac11-4346-a351-e13816b2ac1c	a9c1afa5-07b6-490f-947e-14e78dc15938	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
62dca9b2-be1e-4cca-a407-ea6d4cabfa3e	a9c1afa5-07b6-490f-947e-14e78dc15938	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
94bbe17f-0933-41c3-bc01-22483b390599	2813b69a-4169-4ac8-9f3c-d697678a499a	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
65d5ceac-3306-469b-a146-7534a7942295	2813b69a-4169-4ac8-9f3c-d697678a499a	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
493680b4-619c-4114-a8a5-706106da46fc	2813b69a-4169-4ac8-9f3c-d697678a499a	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
fcdf3779-eb0c-469b-b7fe-f8245a643b9f	2813b69a-4169-4ac8-9f3c-d697678a499a	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
83863ebe-2942-434a-bf14-35212ca308aa	2813b69a-4169-4ac8-9f3c-d697678a499a	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
0d175eee-5dc5-4555-ab44-4364dc151107	f45c8aeb-8096-4fe9-8e32-14c21b924623	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
dcec70ad-a1d8-4363-ba0b-fcaaf7964bb7	f45c8aeb-8096-4fe9-8e32-14c21b924623	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
c32300be-4e59-4029-b778-fdaa3b457a1c	f45c8aeb-8096-4fe9-8e32-14c21b924623	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
1f8fffea-fb1d-4a2e-a80e-0dbcd24da055	f45c8aeb-8096-4fe9-8e32-14c21b924623	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
79d35e71-cd97-47db-a52c-ea931c0f7f1d	f45c8aeb-8096-4fe9-8e32-14c21b924623	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
93459c25-bdf1-424a-896d-8a746c05433f	f45c8aeb-8096-4fe9-8e32-14c21b924623	\N	Birthday	2025-12-07	2025	f	t	\N	t	t
5887ec2e-6601-4c88-9ce0-c10436970ebc	7b65060f-a52d-4c01-966b-acb5e351622c	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
b58ae107-f8e7-4fcc-be0b-ff9724074cb0	7b65060f-a52d-4c01-966b-acb5e351622c	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
a4df6c25-4ed4-4b94-a5d0-ec570e59768f	7b65060f-a52d-4c01-966b-acb5e351622c	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
8df5ee1d-5c11-4b38-93c3-4dd3242170cb	7b65060f-a52d-4c01-966b-acb5e351622c	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
cc509b71-baa1-4f50-b0b5-8dda7948228f	7b65060f-a52d-4c01-966b-acb5e351622c	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
7dd94a48-9986-488e-adfa-b47fc0c4a066	7b65060f-a52d-4c01-966b-acb5e351622c	\N	Birthday	2025-02-09	2025	f	t	\N	t	t
646a8e07-5eae-407d-ac29-c0a409564b98	1a344822-7ec2-43df-90c9-2ffbed561c96	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
fbe3eddf-279f-4cb3-a7e2-73c12b7f94c2	1a344822-7ec2-43df-90c9-2ffbed561c96	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
a9994c5a-e92f-49a7-a854-c3bd5f6d3afb	1a344822-7ec2-43df-90c9-2ffbed561c96	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
d79270d5-ebd8-4ce4-a0ab-5818d1dce17e	1a344822-7ec2-43df-90c9-2ffbed561c96	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
a66494d9-c5c6-4db1-bbfc-86829a49291b	1a344822-7ec2-43df-90c9-2ffbed561c96	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
bf49c70d-b5bc-447b-86ef-27c091ea6281	1a344822-7ec2-43df-90c9-2ffbed561c96	\N	Birthday	2025-04-14	2025	f	t	\N	t	t
a4dc1a8a-120b-45d5-b367-72567d0a7771	fd4fa596-b191-4171-998e-4d2a91f83d7b	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
370ae603-f4f8-448d-82ac-a872a921b08a	fd4fa596-b191-4171-998e-4d2a91f83d7b	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
e25aa280-1231-4b53-a782-3d9fb0d629d9	fd4fa596-b191-4171-998e-4d2a91f83d7b	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
f9872efd-3531-42b1-bdde-4589b366733d	fd4fa596-b191-4171-998e-4d2a91f83d7b	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
40a5d6b4-4ef8-4cca-bf9c-0879e4dc2fe4	fd4fa596-b191-4171-998e-4d2a91f83d7b	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
daaeb3a5-8211-4491-a2c0-a6425e1945b8	fd4fa596-b191-4171-998e-4d2a91f83d7b	\N	Birthday	2025-05-30	2025	f	t	\N	t	t
c4a156c6-6775-4a32-9bb2-9ede25893a63	91cffa59-3f67-48c3-a859-e831c19cc8aa	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
52551848-f048-46ed-a44a-46b58304f5f8	91cffa59-3f67-48c3-a859-e831c19cc8aa	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
e799ed9b-34c0-4557-8a17-09f97fa745ec	91cffa59-3f67-48c3-a859-e831c19cc8aa	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
b3aa9d6b-f8f6-4704-86a1-39bb9915bd8f	91cffa59-3f67-48c3-a859-e831c19cc8aa	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
919744d2-17f0-4a9e-8610-c8da69a1fb41	91cffa59-3f67-48c3-a859-e831c19cc8aa	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
18e37e7a-8e8c-4274-982e-c787c975509c	91cffa59-3f67-48c3-a859-e831c19cc8aa	\N	Birthday	2025-05-08	2025	f	t	\N	t	t
cad591e0-19c9-4e9a-a75e-512a99ba886f	92fd4253-eb15-449b-b335-131bd9c01b1f	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
f62b67d1-9feb-4e86-a89e-228a86935a91	92fd4253-eb15-449b-b335-131bd9c01b1f	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
f102b1cb-79c3-4987-af0e-22345a4b3f6e	92fd4253-eb15-449b-b335-131bd9c01b1f	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
56070d0c-78d1-4b49-830d-2eda49792ddf	92fd4253-eb15-449b-b335-131bd9c01b1f	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
7d6e3ceb-a9a6-4bcd-b7a0-e277eaee9308	92fd4253-eb15-449b-b335-131bd9c01b1f	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
15f13584-b6d3-49f9-a524-e929e9573d3a	92fd4253-eb15-449b-b335-131bd9c01b1f	\N	Birthday	2025-04-15	2025	f	t	\N	t	t
99f08d13-a85a-40a3-8848-8b282aecee43	b0c62a5f-a9de-4029-b10e-7a74fde8804c	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
12295942-ad54-466d-a753-7ea4540961d9	b0c62a5f-a9de-4029-b10e-7a74fde8804c	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
243983eb-814c-426b-958e-af507c90e686	b0c62a5f-a9de-4029-b10e-7a74fde8804c	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
983815fa-09b0-4ea8-9421-a6db0848957c	b0c62a5f-a9de-4029-b10e-7a74fde8804c	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
171a7e75-8f04-4333-8323-1c6148936564	b0c62a5f-a9de-4029-b10e-7a74fde8804c	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
725af71a-be72-4744-a357-6138f9f97cbc	b0c62a5f-a9de-4029-b10e-7a74fde8804c	\N	Birthday	2025-01-15	2025	f	t	\N	t	t
1ddd011f-ec9a-4b43-a820-7280ddaf7b0d	dc740a20-08c0-4309-8f70-102614afbbd1	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
506c32fb-7f29-4122-9f96-9dfc7ae608d3	dc740a20-08c0-4309-8f70-102614afbbd1	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
58ac3a81-9465-45f0-9d5f-6780cf565902	dc740a20-08c0-4309-8f70-102614afbbd1	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
285fef0f-3554-400b-8707-eedf284888ee	dc740a20-08c0-4309-8f70-102614afbbd1	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
fb2962c1-2655-40db-b2fe-6bd53ce65a9c	dc740a20-08c0-4309-8f70-102614afbbd1	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
814c5635-1b09-4f0d-906a-e4cfcc1e6fb4	dc740a20-08c0-4309-8f70-102614afbbd1	\N	Birthday	2025-05-18	2025	f	t	\N	t	t
1e94ea39-2ebc-4d08-aeb3-85d66fb1e0fc	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
19474c3b-3835-43bd-b0b2-5421d976e844	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
e3cf2d36-2cdb-4ece-b0c9-c3d3df0dcc61	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
0cac9698-5b32-4c33-ba17-388065d112f9	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
998fda0b-4e1d-4e89-922a-28db133a44c0	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
1a696f67-9527-44a9-aeaf-764f5489009a	bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	\N	Birthday	2025-07-16	2025	f	t	\N	t	t
67c1f4b1-f03a-4688-9bbb-a9d04d6ae640	aed81c0c-b245-44e5-8eae-96c9d59a7b39	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
f2baa037-ce19-47b7-a1ae-8cf7a1c5a63c	aed81c0c-b245-44e5-8eae-96c9d59a7b39	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
167de902-7147-4775-b30b-6e0f8b176b45	aed81c0c-b245-44e5-8eae-96c9d59a7b39	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
ce4e0d37-874e-4317-b642-a7d1d1844c2e	aed81c0c-b245-44e5-8eae-96c9d59a7b39	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
f82f750f-5fb7-4e46-8c45-e15d99bb9dbf	aed81c0c-b245-44e5-8eae-96c9d59a7b39	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
c3d38720-dbd5-4eb2-b937-4a73f8db2429	aed81c0c-b245-44e5-8eae-96c9d59a7b39	\N	Birthday	2025-02-12	2025	f	t	\N	t	t
10ebf59b-b38c-4d33-aed6-17a82ffb3ead	1ead4b3e-b9c8-435a-bb25-22f598405895	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
81a8e685-1d11-4ace-8c17-d37579dde8cb	1ead4b3e-b9c8-435a-bb25-22f598405895	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
48b8dd50-42d7-4116-9768-b04b16e347fc	1ead4b3e-b9c8-435a-bb25-22f598405895	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
4bc0ab6a-11f7-4378-828f-cee4e476728e	1ead4b3e-b9c8-435a-bb25-22f598405895	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
f1fbad4d-97b0-458b-aa43-b62630ac8995	1ead4b3e-b9c8-435a-bb25-22f598405895	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
d537dcad-47df-467f-870b-5156e7724d6b	1ead4b3e-b9c8-435a-bb25-22f598405895	\N	Birthday	2025-01-25	2025	f	t	\N	t	t
9d0fc7e9-62b6-4bbb-8a4a-021708f76aab	073aa1fc-d43b-467b-a20f-1c731b4ced50	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
b7214e3c-6591-4f06-b844-6ad5209781db	073aa1fc-d43b-467b-a20f-1c731b4ced50	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
7e3407f2-7421-42dd-bc74-c4c453cbf011	073aa1fc-d43b-467b-a20f-1c731b4ced50	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
363246d6-f2f0-465c-9063-c348d3280bbe	073aa1fc-d43b-467b-a20f-1c731b4ced50	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
6190bdf8-0591-4e6b-b734-d80bd62158ae	073aa1fc-d43b-467b-a20f-1c731b4ced50	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
11f9437d-96db-4c88-9dba-75aac8cb4737	073aa1fc-d43b-467b-a20f-1c731b4ced50	\N	Birthday	2025-02-27	2025	f	t	\N	t	t
1d922ce8-cbdb-4f4f-9899-a43e0e8269da	52548de8-bd98-4c28-b190-8644ca081673	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
e318cfd7-d565-4c32-88fd-6ca67b323121	52548de8-bd98-4c28-b190-8644ca081673	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
d7a33309-bf2e-41df-97bc-6ab901933326	52548de8-bd98-4c28-b190-8644ca081673	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
6f30ff7b-dfa9-4c42-be5b-dcc81eeab489	52548de8-bd98-4c28-b190-8644ca081673	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
da82cdd5-9d4a-4bff-9b4f-c43596c814d8	52548de8-bd98-4c28-b190-8644ca081673	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
435fc014-c323-44f4-a2b4-72ae1fe17d43	52548de8-bd98-4c28-b190-8644ca081673	\N	Birthday	2025-07-30	2025	f	t	\N	t	t
34f0f7a7-9350-4b8d-915c-75c96595a2ac	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
7913fc06-37e7-403e-9d86-14252e686826	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
ed43c5c8-c4cf-43e5-8c22-08a75e9b5c84	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
4e7e6bcc-680c-4728-b876-a4ce4c52af77	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
a2e98b87-7aa7-40cf-bfb0-b3560ca0b14e	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
2d01e04b-02ed-4fa6-89be-5c1cd820da46	da99f25e-3e5d-4c1b-875b-1efdd62b4b35	\N	Birthday	2025-01-12	2025	f	t	\N	t	t
63b3672b-2ccd-4419-90db-bc7fcdcc2199	7411f582-b666-4ace-93cf-6eea022e350b	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
9a506315-77a8-4964-b073-baae358cfdfd	7411f582-b666-4ace-93cf-6eea022e350b	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
e2961e3f-2f81-4c78-a0ac-6e77c98316d2	7411f582-b666-4ace-93cf-6eea022e350b	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
1be5b1b6-a729-4428-8c88-856a634b78d5	7411f582-b666-4ace-93cf-6eea022e350b	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
f935ea15-3365-435f-b56a-b4ddf7945fe9	7411f582-b666-4ace-93cf-6eea022e350b	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
5e036eec-401f-4a42-916c-e6440759c9b6	7411f582-b666-4ace-93cf-6eea022e350b	\N	Birthday	2025-11-20	2025	f	t	\N	t	t
a215c8c0-cc3c-41cc-9b71-1f19278bc5e8	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
93ceb138-2579-48ef-9f7e-a5a3bacea9b1	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
5da62f6e-fe32-4106-b667-1cdd0d4faad8	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
8ea670fe-d3da-47bb-9452-2252a4592118	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
63452be4-647f-4c0c-a75e-cc593d07ba04	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
62bc765b-edd8-4bb7-8284-c3060a3467b2	3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	\N	Birthday	2025-10-31	2025	f	t	\N	t	t
72aae8a6-7c3c-4d37-94a8-9de973e0628c	b146db6b-7241-4523-bfbf-8f63a7c3a794	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
0c099946-108e-4e04-9a8a-4e46afffefbb	b146db6b-7241-4523-bfbf-8f63a7c3a794	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
1bcf9c4c-4bd6-4a98-befc-147b1b335a8a	b146db6b-7241-4523-bfbf-8f63a7c3a794	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
8bf9ff90-91f3-4242-807a-c7ca10ab3d82	b146db6b-7241-4523-bfbf-8f63a7c3a794	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
34862808-af4d-4bab-9181-9629412255f7	b146db6b-7241-4523-bfbf-8f63a7c3a794	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
027068f7-9079-4398-90ea-fb065808cc18	b146db6b-7241-4523-bfbf-8f63a7c3a794	\N	Birthday	2025-09-17	2025	f	t	\N	t	t
a9fce3b3-79fc-4368-8ea5-032fdce33aef	d468ab90-d8d5-47ad-82ab-d8e550998496	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
aed011de-b968-4002-9cf6-0290e58d85c6	d468ab90-d8d5-47ad-82ab-d8e550998496	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
807d19ee-bb0c-4f58-8827-6ff6fdbd9204	d468ab90-d8d5-47ad-82ab-d8e550998496	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
42f0820e-76fd-47a2-9aa4-058d9cb342cc	d468ab90-d8d5-47ad-82ab-d8e550998496	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
695916d7-644b-41bb-b8bd-6c6fb029400f	d468ab90-d8d5-47ad-82ab-d8e550998496	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
b3504a94-c216-4aea-a199-f4f61efe34cd	d468ab90-d8d5-47ad-82ab-d8e550998496	\N	Birthday	2025-06-12	2025	f	t	\N	t	t
042e6f3f-5ed2-49a1-9fd9-f27bfd6b5126	0287b156-cc31-4a72-892d-8901194cd835	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
2416026a-a606-45a4-8263-d1f0c6622929	0287b156-cc31-4a72-892d-8901194cd835	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
8163fea7-8623-43cc-b6ec-0619b6cc27f4	0287b156-cc31-4a72-892d-8901194cd835	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
3080dbd7-57e3-458e-9a5b-70e0530f5dfa	0287b156-cc31-4a72-892d-8901194cd835	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
32f80c7c-dba0-4bce-9a9a-5ed397431aa2	0287b156-cc31-4a72-892d-8901194cd835	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
7233f6ea-0e58-47f5-82bd-5697c63ae40b	0287b156-cc31-4a72-892d-8901194cd835	\N	Birthday	2025-06-13	2025	f	t	\N	t	t
e5869fd6-9de8-4879-9be9-b21ee2e5d016	bfc24820-93d6-4b3a-8cc5-3199db9c4946	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
a7eced9f-3f39-410a-9a24-b68a84d8986b	bfc24820-93d6-4b3a-8cc5-3199db9c4946	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
74b62547-6f99-444e-9cb5-1df8dbfc83d2	bfc24820-93d6-4b3a-8cc5-3199db9c4946	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
aaee8dbe-e45d-4ff4-9645-690969b23859	bfc24820-93d6-4b3a-8cc5-3199db9c4946	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
100cd15f-830a-4111-806d-c49f63b71c23	bfc24820-93d6-4b3a-8cc5-3199db9c4946	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
46482bc4-cd24-4bd0-a170-3c8e22e5ebce	bfc24820-93d6-4b3a-8cc5-3199db9c4946	\N	Birthday	2025-09-01	2025	f	t	\N	t	t
4a9196ad-e9c2-472f-a334-8bbdbb817eaa	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
a4286105-255f-45ef-83ee-e10eaeacdf69	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
2766773e-0f69-4c02-aaab-fbe806d6254e	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
99cc2a3b-195e-4bd1-9eea-f77576b1e67f	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
50a72f7f-83a9-438e-b03a-81618dd57a11	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
cd3c776d-f927-4069-84b7-aa501e327247	3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	\N	Birthday	2025-01-23	2025	f	t	\N	t	t
79f73c98-a62f-434e-adeb-521bd5e33ace	0f0acf51-75e3-4cc8-8708-68338f128056	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
c658ed6d-0655-4279-9bc5-18ad84886cec	0f0acf51-75e3-4cc8-8708-68338f128056	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
e943cbc4-521c-4719-b4a2-6666d6abd7c6	0f0acf51-75e3-4cc8-8708-68338f128056	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
5a538e59-fe84-4f09-8fef-f93e0228031c	0f0acf51-75e3-4cc8-8708-68338f128056	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
0ecb8c6d-1768-46db-898b-e79cfd75f050	0f0acf51-75e3-4cc8-8708-68338f128056	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
713743eb-cab1-4760-8d5a-445499f6586e	0f0acf51-75e3-4cc8-8708-68338f128056	\N	Birthday	2025-11-01	2025	f	t	\N	t	t
9802fd65-df02-49bd-accd-bdb638cf7891	63d1de38-c149-4d7f-9530-0150c64a7ba2	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
bdcc23a3-cfe9-4983-8913-abca68ab179d	63d1de38-c149-4d7f-9530-0150c64a7ba2	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
daf480b4-6c6e-412b-a4a6-8681ffe1f1aa	63d1de38-c149-4d7f-9530-0150c64a7ba2	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
fa85ae7f-5454-473a-9f8a-d7c8de892111	63d1de38-c149-4d7f-9530-0150c64a7ba2	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
6d968a4d-4454-48b2-933e-b26f26e94615	63d1de38-c149-4d7f-9530-0150c64a7ba2	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
d796efe8-deee-47c2-9b11-3c4540517d0d	63d1de38-c149-4d7f-9530-0150c64a7ba2	\N	Birthday	2025-09-03	2025	f	t	\N	t	t
e9609ac1-7d70-4aa6-8eff-3b61745ac066	867d8851-47f2-4eb8-867c-fd1254012b7b	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
1ff3ac33-bef0-4805-8ae9-aae4c86d9ca3	867d8851-47f2-4eb8-867c-fd1254012b7b	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
c24dc102-0a36-4e86-98c1-ce03e82c1e41	867d8851-47f2-4eb8-867c-fd1254012b7b	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
57da60aa-88d2-44e9-9607-260ceaf43cba	867d8851-47f2-4eb8-867c-fd1254012b7b	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
4009296b-9542-44d0-ad74-0f3225799562	867d8851-47f2-4eb8-867c-fd1254012b7b	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
7e7364a0-3d60-4954-a43d-c131c24da648	867d8851-47f2-4eb8-867c-fd1254012b7b	\N	Birthday	2025-09-12	2025	f	t	\N	t	t
b1871bd6-ea20-41f1-9e91-7149d0c86517	fd5f716e-41a3-4b32-a638-bbd9f5086c69	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
5b85010b-05b9-4b59-a2f1-9749f63a0e9e	fd5f716e-41a3-4b32-a638-bbd9f5086c69	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
c36b6b91-24bd-49fc-bc31-7cb6f6ece584	fd5f716e-41a3-4b32-a638-bbd9f5086c69	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
621c35de-50b7-4c41-838b-c5ecea569fcc	fd5f716e-41a3-4b32-a638-bbd9f5086c69	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
0afe6cdc-766d-4007-a090-37b5320c3f9d	fd5f716e-41a3-4b32-a638-bbd9f5086c69	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
56bb0439-7010-4519-a029-eb89b58e14f6	fd5f716e-41a3-4b32-a638-bbd9f5086c69	\N	Birthday	2025-05-23	2025	f	t	\N	t	t
8c105755-5606-4509-9a8b-5b6f2b4be58c	1e2b870e-9a57-4968-9854-25b0eaf0462f	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
40a0a041-ee12-4275-9a98-437d8a87a88f	1e2b870e-9a57-4968-9854-25b0eaf0462f	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
43ce318d-9597-4d33-b62a-c10405581e1f	1e2b870e-9a57-4968-9854-25b0eaf0462f	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
048c81ba-8794-4aa4-aa51-94cb841bc8dd	1e2b870e-9a57-4968-9854-25b0eaf0462f	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
03263ecd-eb02-4a50-80c3-19f46a9c6e63	1e2b870e-9a57-4968-9854-25b0eaf0462f	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
22360279-110a-4c40-974a-f1400ecc3fee	1e2b870e-9a57-4968-9854-25b0eaf0462f	\N	Birthday	2025-12-10	2025	f	t	\N	t	t
fffaea35-a2d4-4f49-b749-255a34272a1a	ab539ed0-6026-4888-b81a-21f9c28f1243	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
8b76fd97-7c04-4b73-9eb1-5d62abb1dc99	ab539ed0-6026-4888-b81a-21f9c28f1243	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
a817f848-7735-433b-96c7-e08dae0c65c7	ab539ed0-6026-4888-b81a-21f9c28f1243	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
cadc942b-a161-4389-bff9-459d58e1e642	ab539ed0-6026-4888-b81a-21f9c28f1243	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
058bc295-5e37-4bcc-b723-a561e4b59cff	ab539ed0-6026-4888-b81a-21f9c28f1243	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
11639c75-42db-49a5-b630-0dd3fa831784	ab539ed0-6026-4888-b81a-21f9c28f1243	\N	Birthday	2025-07-02	2025	f	t	\N	t	t
8377a3ce-efc6-45ae-bccb-27c5088485dd	152cf34b-c476-4c9b-b9b1-d52774244ed9	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
06c893ed-5271-42e3-ba36-3bcdcf4bd3f3	152cf34b-c476-4c9b-b9b1-d52774244ed9	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
c94a0718-5097-4508-9ecc-080e6c6ef6ca	152cf34b-c476-4c9b-b9b1-d52774244ed9	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
64b96fc8-34c4-45c2-a99a-3962ae0b7d42	152cf34b-c476-4c9b-b9b1-d52774244ed9	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
a3d350f9-aba2-4804-899c-b9cfa8811857	152cf34b-c476-4c9b-b9b1-d52774244ed9	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
3a4142b0-7611-44a9-9417-c5d82e1eccca	152cf34b-c476-4c9b-b9b1-d52774244ed9	\N	Birthday	2025-03-24	2025	f	t	\N	t	t
bce3e4c1-b3e4-429a-893f-432cb9e6c389	7929fc04-2187-4c75-b51e-b97691707992	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
d533d09e-60aa-4370-87d9-8a1a47124f75	7929fc04-2187-4c75-b51e-b97691707992	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
1df69eb8-c358-45ea-8836-6f7791681e0f	7929fc04-2187-4c75-b51e-b97691707992	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
aacf62e1-2c40-49a1-b83b-1c6556f7d604	7929fc04-2187-4c75-b51e-b97691707992	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
53d2c8dc-37a0-49e9-83fc-0d4256b9aff0	7929fc04-2187-4c75-b51e-b97691707992	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
04c368da-b597-4665-910c-10c0a6276398	7929fc04-2187-4c75-b51e-b97691707992	\N	Birthday	2025-05-06	2025	f	t	\N	t	t
9db18500-2139-4b55-ae2a-f064291da4b1	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
f98f6cb0-790a-4822-909a-87cf8d02a284	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
10a31a0d-26cc-48f1-a6dc-6a1299c43314	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
2f7fef5b-6263-4399-825a-5a2fd0183179	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
7ccf1982-db86-4c4d-b291-237f891b4cd1	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
2c338d5a-b863-46b3-bd3c-89aa3559b2bc	45c97bcd-4d72-40cb-a7ad-42319eebcd8b	\N	Birthday	2025-08-29	2025	f	t	\N	t	t
6cfb308a-055d-41a7-98fc-7fdeeac1f6ec	bdb0badf-1afd-4b9e-88bc-b032a2d12fe0	\N	Birthday	2025-04-17	2025	f	t	\N	t	t
be5b9127-f4b7-491c-a859-8192de24e396	516de52e-d09f-424f-bd5d-9c6ddcb7a934	\N	Birthday	2025-07-23	2025	f	t	\N	t	t
fd1a09c6-58da-4400-9bd0-d281542e9e64	44b61756-9dd1-4652-98d9-bb4d44ac4536	\N	Birthday	2025-07-07	2025	f	t	\N	t	t
0e654bac-7599-4a52-8155-b03e0e6dfaa1	cf4a1460-9f62-4d11-a722-fd7a2519f1c8	\N	Birthday	2025-02-21	2025	f	t	\N	t	t
f2f03289-b293-4ae5-8f2b-b3247261b332	b7be4ae5-fdb3-49cc-99ca-d44604cb67b1	\N	Birthday	2025-04-21	2025	f	t	\N	t	t
0e6d1075-5252-48d4-a3b1-4c18961d824f	1be50aec-1d30-4eba-ba90-7881125a2851	\N	Birthday	2025-04-19	2025	f	t	\N	t	t
6a824182-5707-47c6-8749-a594bca26aa6	06881755-105b-4d39-81c3-1bab2cbe4b05	\N	Birthday	2025-10-04	2025	f	t	\N	t	t
b981cb47-db9d-418a-a2ac-301649b598ea	dd2135ea-2bee-481d-93f8-e780fe8901ab	\N	Birthday	2025-07-12	2025	f	t	\N	t	t
9f9c554c-7571-4bdd-87f6-094275d592f2	f50de9b3-d983-4059-991c-8bb08e0c9525	\N	Birthday	2025-11-08	2025	f	t	\N	t	t
b541de1d-1883-44c1-b02b-387694779407	42191cd3-bac0-4d71-addf-185bea7ddcf7	\N	Birthday	2025-01-24	2025	f	t	\N	t	t
debc64e8-0a1e-484e-911a-d9f8a276ae3c	e0ce3d37-a21e-4b38-a90c-080945c8efc9	\N	Birthday	2025-05-13	2025	f	t	\N	t	t
f2f99432-a55a-4ccb-a4b9-0fe6ceceed81	ec52a015-5566-4cfb-aac5-488dbc4dbada	\N	Birthday	2025-03-04	2025	f	t	\N	t	t
2247b74c-d1e8-456a-bf82-dc3b0773f09f	534fe8a2-a3a1-45da-bd2c-5f77787d2683	\N	Birthday	2025-09-04	2025	f	t	\N	t	t
f245bfb0-ab2c-4f87-98fa-a3daf163fa55	3d3ed6be-5912-44ec-9ea1-42e3fd795aad	\N	Birthday	2025-05-21	2025	f	t	\N	t	t
e825f318-12ee-494a-98a0-4a233113bb1d	4c494473-d1fa-4526-a01a-8ab3b49094b5	\N	Birthday	2025-08-03	2025	f	t	\N	t	t
d533e015-ba8d-4f95-a5de-3c8f10f3b670	c7038261-0c43-46ba-9548-27d36d4a0943	\N	Birthday	2025-10-01	2025	f	t	\N	t	t
e93e3557-a60d-45e3-9596-ba13bbfbf343	d5c5450e-2bf9-4285-8eeb-c23b105d7ee2	\N	Birthday	2025-03-02	2025	f	t	\N	t	t
eeb83b84-8fb9-4cd0-982b-a396c4e08fe3	c487be02-1d06-4cdb-9916-2d9b12175c19	\N	Birthday	2025-06-30	2025	f	t	\N	t	t
0bee56dd-42b3-47f1-b6e2-3cc3fcf4d51e	f8e0a69a-9056-4809-93c0-e9498b9b0373	\N	Birthday	2025-04-13	2025	f	t	\N	t	t
d8de50f3-702f-48ed-8929-b5a1f4f87b50	22a5c782-4013-4beb-a8ed-6009236b512b	\N	Birthday	2025-03-07	2025	f	t	\N	t	t
61728c36-9077-4da6-8abc-33d4d6052e43	cb9b3c65-1267-4e33-8799-bba514db112f	\N	Birthday	2025-05-14	2025	f	t	\N	t	t
2dc757a3-e848-41f4-aab3-2345888da2d8	10d33777-4768-448a-9ebd-8e046858816d	\N	Birthday	2025-07-10	2025	f	t	\N	t	t
a6a2eebe-d84c-4d5c-b368-1645b970b3e2	a9d21e92-90bd-4f0a-b1b5-273c80f1d3e0	\N	Birthday	2025-01-16	2025	f	t	\N	t	t
fd59a29b-a28f-433a-adb1-c1379d6f8bb3	a0de8555-6adf-4e6a-aa3d-3c36394eeb7c	\N	Birthday	2025-06-27	2025	f	t	\N	t	t
eab6fde5-0296-45a6-9d16-f3fba36769d2	881f6633-5dbe-4048-a042-67e3b060dcbd	\N	Birthday	2025-07-25	2025	f	t	\N	t	t
3a6c31de-51bb-461b-9d23-fc602ca5d3f9	00d8981b-1b86-4bc2-8545-4ef50d2c1a30	\N	Birthday	2025-09-04	2025	f	t	\N	t	t
ee88e536-c27a-48c2-a25f-4d82c5723b87	97bcd225-9b6d-4881-a6a4-8fc8a79ffe65	\N	Birthday	2025-11-03	2025	f	t	\N	t	t
a48fbf0a-a51b-48f8-9f13-30b861f9a66d	84791cd5-4ee1-42eb-8d8e-9a4fc6e9710f	\N	Birthday	2025-05-28	2025	f	t	\N	t	t
ba7f5390-ebce-4cf7-9469-9dae4be4f788	42301bc8-f522-43b6-a7ca-b968d79e9885	\N	Birthday	2025-12-16	2025	f	t	\N	t	t
3c29c951-ba72-4f48-a4ef-83406ab717f8	2f7a654c-e28c-4c43-a4e5-8f593b47844f	\N	Birthday	2025-02-13	2025	f	t	\N	t	t
15f80e4a-1f7c-420f-8f3b-2c9f6719b124	5fda6137-bdc0-4a13-b30d-5e80ad18ad98	\N	Birthday	2025-01-17	2025	f	t	\N	t	t
fc0b85da-3176-46b8-a165-20a37f608d7c	8c0454b0-93c9-4d4f-a267-f3599fd896b3	\N	Birthday	2025-01-15	2025	f	t	\N	t	t
4454d0d8-93a2-4878-80a3-dd24f881e9b2	6c03e1ca-ae9c-4e84-9bac-b0dd3a7489b2	\N	Birthday	2025-12-04	2025	f	t	\N	t	t
610531a2-6515-4ed7-be3f-5b1d788aa2b0	862df30c-35dc-4393-84a7-39dd7bc6c25c	\N	Birthday	2025-10-04	2025	f	t	\N	t	t
5cb0f671-26c7-4a02-83e1-64608b2dd006	cf01bcbf-e2b6-4f2c-9ce3-c020d651f589	\N	Birthday	2025-04-07	2025	f	t	\N	t	t
e16172c4-0490-4025-998c-20ba147e045d	ec223c77-2215-46e1-9737-7b0691ee9dec	\N	Birthday	2025-04-12	2025	f	t	\N	t	t
a33c39e5-1a4f-4225-8657-aebdad703c4c	033ed301-938e-4ded-86a9-80d19a5af87b	\N	Birthday	2025-02-18	2025	f	t	\N	t	t
33f5ed27-0211-4a0a-9ea0-6f33951cf676	ddeaf477-7574-4379-b9a9-66c5f329182d	\N	Birthday	2025-06-24	2025	f	t	\N	t	t
34c08553-2dea-458d-9069-9c774310cbf1	7363026d-d557-48bf-abc4-bf047cbdb2f6	\N	Birthday	2025-08-27	2025	f	t	\N	t	t
31aaa24b-43ec-44da-b6f1-edbe96a27bf0	407daabe-2281-4b0a-a1c3-d7a0a7025937	\N	Birthday	2025-09-19	2025	f	t	\N	t	t
76fe0446-a75d-46da-8750-100d2b936ebf	da408a2a-2600-4c9d-83e2-bd4c06541377	\N	Birthday	2025-02-08	2025	f	t	\N	t	t
b5f4e88c-3f9d-431a-8725-ef30bc7812a1	018cd420-0392-4e4f-a028-08066276796a	\N	Birthday	2025-09-09	2025	f	t	\N	t	t
6e68928f-f162-49e6-86ce-3908d5e502b3	c12ddf9f-ba3f-4ddd-a457-500291817bef	\N	Birthday	2025-01-08	2025	f	t	\N	t	t
fcc29403-01f9-477a-b2c2-30d920433ed8	1f94c576-6840-4721-9d9b-26ef524e1231	\N	Birthday	2025-08-04	2025	f	t	\N	t	t
90991d34-5b5f-4abd-9fbc-4b4cd50ecbf8	577a5ae2-3a39-40ce-acb2-01e7287c3e73	\N	Birthday	2025-10-21	2025	f	t	\N	t	t
38f04238-6ff5-4fe5-8d66-4bc338917c6e	99687395-9670-484a-8c81-76db323607af	\N	Birthday	2025-12-09	2025	f	t	\N	t	t
adac3ea9-d78a-4dd4-89ba-d8c8df8716ae	796a3170-e89f-44a4-9ec9-5f68c2bce452	\N	Birthday	2025-05-25	2025	f	t	\N	t	t
765fda9e-dbd2-4f6f-b6fd-4c61f9395d4c	64da5b20-4de3-4a1d-b24f-c724733a8e19	\N	Birthday	2025-02-25	2025	f	t	\N	t	t
3cec7207-c024-4b73-a279-06c9aa4b8ca2	d1e7c534-5899-4344-b1e5-6563d68b53b8	\N	Birthday	2025-03-04	2025	f	t	\N	t	t
c993e333-6cbd-4146-9ce9-a5e306320f96	2bdac2c0-e3af-429a-985d-3cdf6e5b56f5	\N	Birthday	2025-03-14	2025	f	t	\N	t	t
980817ef-458d-4c36-b0d1-0d5eacee6e00	9510befc-aabf-4c03-a80d-1da0de2e7c36	\N	Birthday	2025-11-23	2025	f	t	\N	t	t
3c795b2e-2152-4514-8d5b-5d86233538a0	b5c0b95a-f4ef-49de-a321-1e76a05217aa	\N	Birthday	2025-02-16	2025	f	t	\N	t	t
d33512a9-2e75-4f16-a791-bf52139b0cee	ec4a60f6-d16c-4b1a-a24b-8bd9345b3f33	\N	Birthday	2025-12-27	2025	f	t	\N	t	t
7eaba52b-56bf-4a28-b8f6-f1935dcf3c3a	5fc5dd3b-479f-4891-aae9-25a399e79f08	\N	Birthday	2025-12-31	2025	f	t	\N	t	t
55d2169c-b1fe-4d56-880b-9b2c41cbaea2	c7fd4a92-209a-4ad9-aaf5-d5aadca241b5	\N	Birthday	2025-05-28	2025	f	t	\N	t	t
dada8a85-3543-418e-99c2-256abe12b378	011ee2bc-4357-48af-852f-6313bfe6b1a5	\N	Birthday	2025-03-29	2025	f	t	\N	t	t
bfc577b3-7286-48b9-8a3c-c41b3efde391	848e8bd1-9eb8-4d20-9756-e5e1210cdca5	\N	Birthday	2025-09-23	2025	f	t	\N	t	t
b44b7177-c214-4a6c-bcc2-b9b8a55497c3	86312021-6979-43a8-8bd3-1285254e2e20	\N	Birthday	2025-07-03	2025	f	t	\N	t	t
94fad9ba-3320-4c3a-a926-f094b943c3fe	6f553898-6964-4680-9bdb-736e799ab4a1	\N	Birthday	2025-12-25	2025	f	t	\N	t	t
01ecaec7-9077-4243-9173-3218eca37bc3	8b40c599-aaeb-40a7-b65d-56d9efb71665	\N	Birthday	2025-03-01	2025	f	t	\N	t	t
b09977c0-1c90-455a-b6a6-f220e8deb0f0	b7995e4d-c689-4c65-978a-f8d2ae2a58ba	\N	Birthday	2025-11-18	2025	f	t	\N	t	t
0f6fc5d9-be70-4940-8ec5-0f10cbf7c7e7	2e34c198-cced-4282-841a-5c7402264b00	\N	Birthday	2025-07-20	2025	f	t	\N	t	t
51fbbf3f-c052-4492-a040-c460ab161443	3a5ecba3-2cc9-4624-9ba7-372abdccf47d	\N	Birthday	2025-03-01	2025	f	t	\N	t	t
72058531-be4c-4530-a1f5-c6c660fda1be	0c11eae4-071d-4db7-8bbc-e1b64b82c7ff	\N	Birthday	2025-07-10	2025	f	t	\N	t	t
a1042be9-56a1-46db-93d5-9cfe54049d24	525ea0ae-471a-4068-b979-b065b9cc72c3	\N	Birthday	2025-09-04	2025	f	t	\N	t	t
b8afdb61-7ba9-4da8-bd2b-21addbb78b56	3b760138-7112-4d79-be82-b0adc3f26c58	\N	Birthday	2025-02-09	2025	f	t	\N	t	t
4d3faa32-a2b9-4c9b-997a-027b9861a3d4	69e6ceb8-0ac3-4123-9779-3d73f61d265a	\N	Birthday	2025-07-30	2025	f	t	\N	t	t
2c68768d-f434-4e9f-8666-fe949c8400a9	6c7102cd-60e7-402e-996f-c86803c9bebf	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
f7ccafed-669b-4d44-8e65-2d9fbf23bc4b	6c7102cd-60e7-402e-996f-c86803c9bebf	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
31ca6bc0-83ab-47b7-b941-66614d585bea	6c7102cd-60e7-402e-996f-c86803c9bebf	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
9c84489b-ec9f-442b-abc8-85051ee5b9c5	6c7102cd-60e7-402e-996f-c86803c9bebf	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
4511cadb-d54c-48cc-91aa-dc65aa0eee72	6c7102cd-60e7-402e-996f-c86803c9bebf	\N	Birthday	2025-06-05	2025	f	t	\N	t	t
144facc5-66dc-48f9-9b40-4682d2db7f03	bfc071d3-39cb-4004-a88c-d38cf598da4b	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
ba753d79-9e27-48ae-877c-c816acb3af21	bfc071d3-39cb-4004-a88c-d38cf598da4b	36ab785f-b0b5-41f7-ac3f-6fc88e198a08	Christmas	2025-12-25	2025	f	f	\N	t	t
5d9f4816-0b12-40fc-91f4-f709b9d5f858	bfc071d3-39cb-4004-a88c-d38cf598da4b	73da9f6e-3058-4930-94c9-7483385b0fc9	New Year	2025-01-01	2025	f	f	\N	t	t
66091cd9-b291-4c22-93bf-960b170f6c38	bfc071d3-39cb-4004-a88c-d38cf598da4b	bba5a02a-95cf-4d30-bbc3-ff465d43e785	Independency	2025-09-16	2025	f	f	\N	t	t
46deb28b-c762-46e6-a5e3-a82b9aba5739	bfc071d3-39cb-4004-a88c-d38cf598da4b	f05896bd-56e0-440d-882e-81aff28daee8	Puebla Battle	2025-05-05	2025	f	f	\N	t	t
a5aaee32-f3ca-4f4c-97b3-38ed6125b95a	bfc071d3-39cb-4004-a88c-d38cf598da4b	\N	Birthday	2025-03-08	2025	f	t	\N	t	t
61a82f56-a8e1-49ef-b6a8-2d1b36d95224	6c7102cd-60e7-402e-996f-c86803c9bebf	2f706fba-33ed-4505-a4a0-6c2e6a776b12	Mexican Revolution	2025-11-20	2025	f	f	\N	t	t
\.


--
-- TOC entry 5168 (class 0 OID 18926)
-- Dependencies: 231
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.users (id, first_name, last_name, email, start_date, password, role_id, country_id, office_id, is_temp_password, birth_date, contract_type) FROM stdin;
149a4885-f564-4013-9b2e-c5e33ee3bbbc	Admin	Admin	admin@example.com	2025-10-18	$2b$10$5VMtPI/kG5VIvwvLehoGkOyzZsxCfLYjc2TSgm5hVHK46Klz.M9M2	c775a5ca-8343-4e74-bb09-15e88c8d24cb	\N	\N	f	\N	EMPLOYEE
2738fc0b-b700-421a-a1c5-57f69e096ffc	Madrid		madrid@si.com	2012-02-01	$2b$10$Wc7hPAY6z/IIQUW7xi1vOOAA5ui6S3R7vHMoCoMLUpo1YJrcjBAwi	841e2d53-3dff-4adb-b28b-a36739b01339	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	f	\N	EMPLOYEE
a9c1afa5-07b6-490f-947e-14e78dc15938	Tepatitlan		tepatitlan@si.com	2015-10-15	$2b$10$pEkOMcigbh88sWsdwlxNwOeosCywFBiaJzNAUA8G3HcKjzxocLlvu	841e2d53-3dff-4adb-b28b-a36739b01339	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	f	\N	EMPLOYEE
66c252a3-b650-4b79-a425-cb8f0672ef73	Manta		manta@si.com	2015-02-01	$2b$10$O62Bp5EZWs1rw6.ggwtBm.Vjn.WdnpkH2eSmKQ/5c6IAiMgPH4k9m	841e2d53-3dff-4adb-b28b-a36739b01339	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	f	\N	EMPLOYEE
c891760e-ad88-456d-8af4-31b35ea0fbd4	Montevideo		montevideo@si.com	2021-02-01	$2b$10$na7q0CMjBff7yACuq6mtw./ivYkC0SqZ37kOpTlwMJxR7/k7WiT5q	841e2d53-3dff-4adb-b28b-a36739b01339	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	f	\N	EMPLOYEE
2813b69a-4169-4ac8-9f3c-d697678a499a	Queretaro		queretaro@si.com	2019-10-02	$2b$10$paoGsV/DnqjyGa2BH2lIb.6bdykqmIqJ3gqwjmBRSDlKuju6CiRDW	841e2d53-3dff-4adb-b28b-a36739b01339	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	f	\N	EMPLOYEE
dd8f332e-25e0-420f-85a1-10d5f8d0b023	Quito		quito@si.com	2015-02-01	$2b$10$ZZjntXoJTPmjYqnbrA8vv.pXs9AXcuTcXdRh//OnWiQq2EwB.JioS	841e2d53-3dff-4adb-b28b-a36739b01339	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	f	\N	EMPLOYEE
e63f5278-58bf-4880-b340-e4c6d238d581	Valencia		valencia@si.com	2021-02-01	$2b$10$iDNExB4C0pMCeqjepg7E1uaKmDqZ95W08p8r4ZQ6hfjIEVxUxoZZW	841e2d53-3dff-4adb-b28b-a36739b01339	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	f	\N	EMPLOYEE
f5a7164e-be90-4009-b10d-7b89fe8d12b2	Buenos Aires		baires@si.com	2021-02-01	$2b$10$HYjwLPySOppHLR5FL0v7CueAnhjPV/0ikZmIHwAi6kq27sH3IwJim	841e2d53-3dff-4adb-b28b-a36739b01339	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	f	\N	EMPLOYEE
c3568833-3d00-4730-9857-a8bdb8e109b0	Resistencia		resistencia@si.com	2021-02-01	$2b$10$qxk8puSBBRnuDAsrhYbzUemN/NYQ7JozcwKduUOQCtXQialMyQeSS	841e2d53-3dff-4adb-b28b-a36739b01339	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	f	\N	EMPLOYEE
f45c8aeb-8096-4fe9-8e32-14c21b924623	Petra	Burling	pburling0@merriam-webster.com	2016-10-03	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1952-12-07	EMPLOYEE
7b65060f-a52d-4c01-966b-acb5e351622c	Gaultiero	Kasbye	gkasbye1@bandcamp.com	2021-07-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1968-02-09	EMPLOYEE
1a344822-7ec2-43df-90c9-2ffbed561c96	Marjory	Eagle	meagle2@godaddy.com	2019-12-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1982-04-14	EMPLOYEE
fd4fa596-b191-4171-998e-4d2a91f83d7b	Marylee	Cella	mcella3@barnesandnoble.com	2017-06-06	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1959-05-30	EMPLOYEE
91cffa59-3f67-48c3-a859-e831c19cc8aa	Ulrica	Zorro	uzorro4@xing.com	2016-05-22	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1957-05-08	EMPLOYEE
92fd4253-eb15-449b-b335-131bd9c01b1f	Connie	Dickey	cdickey5@technorati.com	2020-01-05	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1962-04-15	EMPLOYEE
b0c62a5f-a9de-4029-b10e-7a74fde8804c	Kennan	Dunne	kdunne6@discuz.net	2020-10-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1998-01-15	EMPLOYEE
dc740a20-08c0-4309-8f70-102614afbbd1	Thurston	MacKettrick	tmackettrick7@topsy.com	2021-09-04	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	2009-05-18	EMPLOYEE
bbf7cdf1-19e7-4dea-ada4-d159d3c586dd	Dory	Storrock	dstorrock8@google.com.br	2012-03-08	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1953-07-16	EMPLOYEE
aed81c0c-b245-44e5-8eae-96c9d59a7b39	Hewett	Rothchild	hrothchild9@photobucket.com	2015-07-06	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1968-02-12	EMPLOYEE
1ead4b3e-b9c8-435a-bb25-22f598405895	Dane	Collen	dcollena@ucoz.com	2020-07-14	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1989-01-25	EMPLOYEE
073aa1fc-d43b-467b-a20f-1c731b4ced50	Kahlil	Brady	kbradyb@yale.edu	2015-05-01	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1984-02-27	EMPLOYEE
52548de8-bd98-4c28-b190-8644ca081673	Piotr	Bidewell	pbidewellc@washingtonpost.com	2020-08-24	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1978-07-30	EMPLOYEE
da99f25e-3e5d-4c1b-875b-1efdd62b4b35	Wendel	Webby	wwebbyd@wikispaces.com	2020-02-05	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1950-01-12	EMPLOYEE
7411f582-b666-4ace-93cf-6eea022e350b	Matias	Turbayne	mturbaynee@bravesites.com	2014-02-20	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1996-11-20	EMPLOYEE
3d9f9bfe-c527-4acd-95e4-03ca6fcf82f3	Nerte	Demelt	ndemeltf@squarespace.com	2010-07-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1959-10-31	EMPLOYEE
b146db6b-7241-4523-bfbf-8f63a7c3a794	Edd	Foker	efokerg@wikia.com	2013-09-16	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1962-09-17	EMPLOYEE
d468ab90-d8d5-47ad-82ab-d8e550998496	Julianne	Silkston	jsilkstonh@surveymonkey.com	2013-01-28	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1991-06-12	EMPLOYEE
0287b156-cc31-4a72-892d-8901194cd835	Vaclav	Sammut	vsammuti@smh.com.au	2011-05-13	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1960-06-13	EMPLOYEE
bfc24820-93d6-4b3a-8cc5-3199db9c4946	Ruthi	Kanzler	rkanzlerj@cnbc.com	2020-11-09	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1968-09-01	EMPLOYEE
0f0acf51-75e3-4cc8-8708-68338f128056	Shaine	Mayne	smaynel@nyu.edu	2017-08-29	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1963-11-01	EMPLOYEE
63d1de38-c149-4d7f-9530-0150c64a7ba2	Cele	Lauchlan	clauchlanm@hibu.com	2024-08-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1977-09-03	EMPLOYEE
867d8851-47f2-4eb8-867c-fd1254012b7b	Trenna	Ubsdell	tubsdelln@netvibes.com	2014-12-12	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1983-09-12	EMPLOYEE
fd5f716e-41a3-4b32-a638-bbd9f5086c69	Timofei	de Lloyd	tdelloydo@google.com	2021-09-03	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1998-05-23	EMPLOYEE
1e2b870e-9a57-4968-9854-25b0eaf0462f	Sawyer	Braganza	sbraganzap@ebay.com	2017-03-30	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1990-12-10	EMPLOYEE
ab539ed0-6026-4888-b81a-21f9c28f1243	Dane	Sommerly	dsommerlyq@google.cn	2014-08-13	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1963-07-02	EMPLOYEE
152cf34b-c476-4c9b-b9b1-d52774244ed9	Gaylor	Tregidga	gtregidgar@wordpress.com	2010-01-27	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	470e8f62-1136-4bb8-924d-2a613c2183e8	t	1973-03-24	EMPLOYEE
7929fc04-2187-4c75-b51e-b97691707992	Costanza	Elloy	celloys@abc.net.au	2018-05-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	1991-05-06	EMPLOYEE
45c97bcd-4d72-40cb-a7ad-42319eebcd8b	Denna	Garlinge	dgarlinget@alibaba.com	2012-06-21	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	2000-08-29	EMPLOYEE
bdb0badf-1afd-4b9e-88bc-b032a2d12fe0	Cissiee	Frisdick	cfrisdick0@cyberchimps.com	2021-04-28	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1968-04-17	EMPLOYEE
516de52e-d09f-424f-bd5d-9c6ddcb7a934	Nancey	MacKenny	nmackenny1@clickbank.net	2019-10-06	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1976-07-23	EMPLOYEE
44b61756-9dd1-4652-98d9-bb4d44ac4536	Edouard	Iacoboni	eiacoboni2@multiply.com	2012-06-28	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1993-07-07	EMPLOYEE
cf4a1460-9f62-4d11-a722-fd7a2519f1c8	Bogart	Deverille	bdeverille3@tmall.com	2016-02-23	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1989-02-21	EMPLOYEE
f94b4889-ef77-4066-96f0-e71d6a25a081	Frederigo	Dragonette	fdragonette4@pcworld.com	2011-11-22	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1953-10-11	CONSULTANT
30e7360e-aaf3-42f7-b6b0-f94bcf506ed4	Marissa	Vickerstaff	mvickerstaff5@independent.co.uk	2017-06-12	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	2001-09-05	CONSULTANT
0b645b89-ab1f-40fd-b0b2-28e3ea5d5e21	Karlyn	Silliman	ksilliman6@tuttocitta.it	2010-05-14	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1995-05-01	CONSULTANT
b7be4ae5-fdb3-49cc-99ca-d44604cb67b1	Vicki	Goforth	vgoforth7@flickr.com	2022-05-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1981-04-21	EMPLOYEE
b53b083d-0d6d-44c1-aa4e-bc1c91fdd83c	Gaylord	Tomlinson	gtomlinson8@scientificamerican.com	2022-12-01	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1999-05-11	CONSULTANT
1be50aec-1d30-4eba-ba90-7881125a2851	Dietrich	Leving	dleving9@example.com	2016-05-01	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1964-04-19	EMPLOYEE
eedf4ba0-c608-4aa8-9bfd-166f4681afd8	Mureil	Allsebrook	mallsebrooka@discovery.com	2021-11-08	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1999-05-05	CONSULTANT
4c241e2f-5410-4db7-90db-ea8119dcb36d	Debby	Foulgham	dfoulghamb@slashdot.org	2013-03-29	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1997-08-29	CONSULTANT
06881755-105b-4d39-81c3-1bab2cbe4b05	Ellswerth	Farfalameev	efarfalameevc@state.gov	2016-10-31	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1954-10-04	EMPLOYEE
dd2135ea-2bee-481d-93f8-e780fe8901ab	Honey	Johns	hjohnsd@bigcartel.com	2023-11-07	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1994-07-12	EMPLOYEE
72638f7a-f780-4517-92f8-877185be54bc	Desiri	Filasov	dfilasove@pagesperso-orange.fr	2018-04-09	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1953-03-25	CONSULTANT
f50de9b3-d983-4059-991c-8bb08e0c9525	Rolando	Blakeden	rblakedenf@cmu.edu	2013-07-29	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1979-11-08	EMPLOYEE
5c99aad8-ac86-486a-bb02-4d1f623c48a4	Francis	Tams	ftamsg@telegraph.co.uk	2013-05-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1998-03-26	CONSULTANT
42191cd3-bac0-4d71-addf-185bea7ddcf7	Loleta	Budden	lbuddenh@state.gov	2024-01-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1957-01-24	EMPLOYEE
e0ce3d37-a21e-4b38-a90c-080945c8efc9	Sylvan	Druce	sdrucei@sitemeter.com	2018-05-13	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1967-05-13	EMPLOYEE
d263f70a-2b93-4344-aa0c-20727f1b90a0	Brynne	Stitson	bstitsonj@miitbeian.gov.cn	2016-07-28	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1958-10-22	CONSULTANT
ec52a015-5566-4cfb-aac5-488dbc4dbada	Hugibert	Lack	hlackk@columbia.edu	2015-05-10	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1988-03-04	EMPLOYEE
7a4106fb-1e1f-472a-86a4-ecd8b5362187	Alon	Streak	astreakl@creativecommons.org	2022-12-22	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1960-04-07	CONSULTANT
534fe8a2-a3a1-45da-bd2c-5f77787d2683	Waly	Scotford	wscotfordm@creativecommons.org	2021-11-20	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	2006-09-04	EMPLOYEE
3d3ed6be-5912-44ec-9ea1-42e3fd795aad	Evvy	Coupland	ecouplandn@hatena.ne.jp	2010-12-13	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1960-05-21	EMPLOYEE
165836d8-df82-4848-918b-4e94a7624bfe	Cordelie	Antonowicz	cantonowiczo@techcrunch.com	2018-02-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1952-01-22	CONSULTANT
4c494473-d1fa-4526-a01a-8ab3b49094b5	Valerie	Illiston	villistonp@wikipedia.org	2015-12-01	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1958-08-03	EMPLOYEE
c7038261-0c43-46ba-9548-27d36d4a0943	Temp	Jutson	tjutsonq@disqus.com	2019-06-05	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1975-10-01	EMPLOYEE
d5c5450e-2bf9-4285-8eeb-c23b105d7ee2	Phillida	Slade	pslader@over-blog.com	2016-08-31	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	1979-03-02	EMPLOYEE
c487be02-1d06-4cdb-9916-2d9b12175c19	Frederick	Chevins	fchevinss@prlog.org	2024-08-23	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	d31d6aa2-10a4-4784-b436-ced557196e9a	t	2004-06-30	EMPLOYEE
aaafb3c4-f142-4d38-bee4-360c4056abb8	Avigdor	Hrynczyk	ahrynczykt@delicious.com	2012-04-20	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	20367888-6289-434f-af7c-6584777e9d64	da3f8206-d84d-449a-a0f2-61a6e604f819	t	1961-05-19	CONSULTANT
f8e0a69a-9056-4809-93c0-e9498b9b0373	Ring	Beavis	rbeavis0@angelfire.com	2017-09-14	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1951-04-13	EMPLOYEE
22a5c782-4013-4beb-a8ed-6009236b512b	Liam	Broader	lbroader1@vk.com	2017-07-14	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1962-03-07	EMPLOYEE
07d6d318-b6d4-4fc1-8ad7-bd013765062c	Harry	Ludye	hludye2@mayoclinic.com	2022-04-20	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1998-01-14	CONSULTANT
7c9b7ebe-fab2-4e13-9ce7-06bfcbbb2183	Kayley	Stickler	kstickler3@slashdot.org	2010-10-21	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1969-10-15	CONSULTANT
cb9b3c65-1267-4e33-8799-bba514db112f	Calv	Jorioz	cjorioz4@istockphoto.com	2020-02-14	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1960-05-14	EMPLOYEE
241155ed-12ff-479d-b8b4-2df3091c504c	Deva	Blackborn	dblackborn5@economist.com	2022-05-28	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1980-01-24	CONSULTANT
10d33777-4768-448a-9ebd-8e046858816d	Dermot	Vauter	dvauter6@e-recht24.de	2013-04-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	2005-07-10	EMPLOYEE
a9d21e92-90bd-4f0a-b1b5-273c80f1d3e0	Paquito	Jakubowicz	pjakubowicz7@netvibes.com	2016-09-01	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1950-01-16	EMPLOYEE
a0de8555-6adf-4e6a-aa3d-3c36394eeb7c	Concettina	Danks	cdanks8@ovh.net	2024-03-30	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1988-06-27	EMPLOYEE
131efb8e-e034-461c-acd1-1e2d61e90a0a	Holden	Hegel	hhegel9@mozilla.org	2022-01-06	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1952-11-18	CONSULTANT
0b86eab4-483a-4dea-80c5-bafd9b5b9d63	Linet	Gatchell	lgatchella@independent.co.uk	2017-12-13	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1971-08-12	CONSULTANT
00fb0cef-a75a-4661-83c5-94faee5eb2ec	Reuben	Ashtonhurst	rashtonhurstb@tmall.com	2013-05-22	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1993-03-26	CONSULTANT
a38a5a4a-d1c0-4e60-b9bb-633839f28126	Moshe	Arnaldo	marnaldoc@nih.gov	2011-04-21	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1999-02-06	CONSULTANT
881f6633-5dbe-4048-a042-67e3b060dcbd	Simonne	Greatbatch	sgreatbatchd@dailymotion.com	2023-09-18	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1953-07-25	EMPLOYEE
00d8981b-1b86-4bc2-8545-4ef50d2c1a30	Dulciana	Gymlett	dgymlette@furl.net	2019-08-05	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1989-09-04	EMPLOYEE
6786618e-6baa-4f96-8e76-b6b4272ab83c	Allx	Christophers	achristophersf@ezinearticles.com	2013-02-27	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	2005-05-04	CONSULTANT
d17ab670-1fb6-4441-b713-d6e80937a392	Ali	Coslett	acoslettg@cbsnews.com	2017-09-08	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	2000-02-01	CONSULTANT
97bcd225-9b6d-4881-a6a4-8fc8a79ffe65	Veriee	Dinning	vdinningh@cloudflare.com	2023-08-29	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1976-11-03	EMPLOYEE
84791cd5-4ee1-42eb-8d8e-9a4fc6e9710f	Bunni	Jime	bjimei@amazonaws.com	2023-05-29	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1978-05-28	EMPLOYEE
3c42205d-f6c0-43d1-821f-f8e8e17bee67	Constantia	Villiers	cvilliersj@homestead.com	2023-02-15	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1972-03-23	CONSULTANT
42301bc8-f522-43b6-a7ca-b968d79e9885	Erica	Reames	ereamesk@artisteer.com	2019-09-09	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1960-12-16	EMPLOYEE
def6d783-26ff-46df-a0eb-95a0347f1b8f	Conni	Potticary	cpotticaryl@weibo.com	2014-02-15	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1970-09-23	CONSULTANT
f2ffaed0-fa34-48b8-9458-7d7c0271749f	Caz	Djurdjevic	cdjurdjevicm@devhub.com	2023-02-20	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1970-05-20	CONSULTANT
a4b9997b-1b43-4c5d-a3da-4c296ec157b9	Petronilla	Espinos	pespinosn@blogspot.com	2012-02-20	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1980-03-17	CONSULTANT
5fbb6596-8af1-43e2-b474-02653d3c2ad1	Gizela	Bote	gboteo@oracle.com	2019-07-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1951-09-14	CONSULTANT
2f7a654c-e28c-4c43-a4e5-8f593b47844f	Byrann	Furphy	bfurphyp@sfgate.com	2016-10-17	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1999-02-13	EMPLOYEE
74843310-4835-4ac9-b1f1-4870e678a5a8	Johnath	Damper	jdamperq@delicious.com	2016-03-21	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1995-08-23	CONSULTANT
83088247-5368-4aa7-bb29-9d8fa4a8ec8d	Don	Boshers	dboshersr@amazon.co.jp	2016-04-20	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1978-12-30	CONSULTANT
5fda6137-bdc0-4a13-b30d-5e80ad18ad98	Adolphus	McInnerny	amcinnernys@usda.gov	2011-08-28	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1960-01-17	EMPLOYEE
ff385364-1072-4566-ae78-02380310645a	Ema	Creaney	ecreaneyt@seesaa.net	2024-10-25	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1954-03-04	CONSULTANT
8c0454b0-93c9-4d4f-a267-f3599fd896b3	Shamus	Charlick	scharlicku@vinaora.com	2018-03-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1963-01-15	EMPLOYEE
6c03e1ca-ae9c-4e84-9bac-b0dd3a7489b2	Seline	Halso	shalsov@imdb.com	2023-01-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1955-12-04	EMPLOYEE
862df30c-35dc-4393-84a7-39dd7bc6c25c	Philippe	Cready	pcreadyw@wisc.edu	2022-05-30	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	2006-10-04	EMPLOYEE
cf01bcbf-e2b6-4f2c-9ce3-c020d651f589	Jo-anne	Benmore	jbenmorex@exblog.jp	2020-09-13	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	2003-04-07	EMPLOYEE
b29986ba-0537-482d-926c-a6b13a8049ee	Livvy	Godleman	lgodlemany@ovh.net	2018-10-21	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1988-07-05	CONSULTANT
c60f4397-4204-4685-b5b7-cbeed51df272	Hedvig	Syers	hsyersz@delicious.com	2017-07-13	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1956-03-29	CONSULTANT
1c7e13d8-0422-4b88-948b-15bc5bec50cb	Brigida	Ginner	bginner10@networkadvertising.org	2018-04-04	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1974-09-12	CONSULTANT
ec223c77-2215-46e1-9737-7b0691ee9dec	Ethelbert	Noller	enoller11@soundcloud.com	2013-10-08	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	2003-04-12	EMPLOYEE
63f48ac1-56b1-484c-a229-06ef4465f8b6	Jacqueline	Kenrick	jkenrick12@xinhuanet.com	2023-10-30	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	c83bb2bd-adb0-4f8d-9637-84cd3a44b570	t	1957-09-05	CONSULTANT
f2d461d5-f465-48eb-bcb2-c7531ed623b6	Ray	Bogie	rbogie13@smugmug.com	2023-08-09	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	46b98239-6c16-49c9-9fdd-73db9532def9	3d158f59-39a6-49dd-89cd-e62982b84a1c	t	1952-04-07	CONSULTANT
033ed301-938e-4ded-86a9-80d19a5af87b	Tiffi	Macbeth	tmacbeth0@desdev.cn	2020-05-24	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	2001-02-18	EMPLOYEE
3aab3ae7-db84-41ed-9006-d4e9be030789	Phillida	Menichelli	pmenichelli1@about.com	2016-02-27	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	2005-06-02	CONSULTANT
94f9c767-b8ba-4456-b243-afa7338c669a	Demetre	Stainburn	dstainburn2@1688.com	2014-01-31	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1964-04-04	CONSULTANT
32f07042-55b2-4a07-82ef-889a62db19a2	Liva	Bringloe	lbringloe3@reuters.com	2010-07-28	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1996-09-14	CONSULTANT
ddeaf477-7574-4379-b9a9-66c5f329182d	Robinet	Alps	ralps4@so-net.ne.jp	2011-04-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1954-06-24	EMPLOYEE
5117ef59-1838-491a-af7b-2bf8e4937659	Suzy	Wenger	swenger5@stanford.edu	2013-06-07	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1973-07-10	CONSULTANT
7363026d-d557-48bf-abc4-bf047cbdb2f6	Corrie	Wehnerr	cwehnerr6@ox.ac.uk	2011-11-05	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1974-08-27	EMPLOYEE
36cd4d8d-f0cf-4e36-a9e0-25cc5ae097cf	Wilma	Kill	wkill7@mapy.cz	2011-05-17	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1997-12-11	CONSULTANT
4c3bba3b-ead2-40da-b232-14283f6232d7	Waldo	Inglis	winglis8@privacy.gov.au	2010-12-16	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1999-08-04	CONSULTANT
407daabe-2281-4b0a-a1c3-d7a0a7025937	Amelia	Lorne	alorne9@facebook.com	2016-01-14	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1968-09-19	EMPLOYEE
da408a2a-2600-4c9d-83e2-bd4c06541377	Garland	Kinde	gkindea@cnbc.com	2024-10-08	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1981-02-08	EMPLOYEE
018cd420-0392-4e4f-a028-08066276796a	Bonnee	Bicheno	bbichenob@prlog.org	2015-04-03	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1968-09-09	EMPLOYEE
c65c9013-3128-48d6-a8b0-d47195e8e916	Arch	Marde	amardec@technorati.com	2023-08-30	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1963-11-28	CONSULTANT
cba8fcb1-c254-45ec-b30f-97c2eef1408e	Vic	Knobell	vknobelld@infoseek.co.jp	2011-05-01	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1984-12-05	CONSULTANT
61e2fbc5-c544-4e7e-81bc-f4948cf3e7cc	Dorolisa	Shafier	dshafiere@de.vu	2019-12-16	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1968-02-28	CONSULTANT
4d5348ec-1ea0-4902-a950-3fc510b73145	Shari	Chadbourn	schadbournf@tumblr.com	2014-06-05	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1963-04-24	CONSULTANT
c12ddf9f-ba3f-4ddd-a457-500291817bef	Anabel	Mackerel	amackerelg@mail.ru	2023-06-10	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1955-01-08	EMPLOYEE
1f94c576-6840-4721-9d9b-26ef524e1231	Patin	Farman	pfarmanh@wikia.com	2015-05-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1960-08-04	EMPLOYEE
b7c8f82f-dc38-4e9a-b9de-fa715fd4ff06	Teodorico	Machin	tmachini@wix.com	2019-04-02	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1972-03-04	CONSULTANT
577a5ae2-3a39-40ce-acb2-01e7287c3e73	Agosto	Gabbatt	agabbattj@walmart.com	2012-11-07	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1952-10-21	EMPLOYEE
61d40228-fa65-4660-8ee5-dd96125187a7	Teddy	Dumphrey	tdumphreyk@1688.com	2018-12-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1999-03-06	CONSULTANT
41075ee3-07cd-4d80-b6c8-524ebba36f6e	Izaak	McIlory	imciloryl@skype.com	2018-01-25	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1980-05-13	CONSULTANT
99687395-9670-484a-8c81-76db323607af	Krystal	Ennever	kenneverm@indiatimes.com	2013-06-04	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1995-12-09	EMPLOYEE
5736b291-95b2-44a9-ae3c-0f2e8e2e1230	Rosella	Jeanon	rjeanonn@craigslist.org	2017-09-21	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	2000-10-11	CONSULTANT
796a3170-e89f-44a4-9ec9-5f68c2bce452	Chelsae	O'Kinneally	cokinneallyo@diigo.com	2017-07-25	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1997-05-25	EMPLOYEE
64da5b20-4de3-4a1d-b24f-c724733a8e19	Marisa	Rosellini	mrosellinip@csmonitor.com	2010-11-27	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1999-02-25	EMPLOYEE
d1e7c534-5899-4344-b1e5-6563d68b53b8	Brennen	Davidge	bdavidgeq@bing.com	2011-08-05	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1968-03-04	EMPLOYEE
2bdac2c0-e3af-429a-985d-3cdf6e5b56f5	Elvyn	Thorrington	ethorringtonr@whitehouse.gov	2010-09-06	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1959-03-14	EMPLOYEE
9510befc-aabf-4c03-a80d-1da0de2e7c36	Katha	Ashford	kashfords@blogs.com	2017-02-25	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	2007-11-23	EMPLOYEE
b5c0b95a-f4ef-49de-a321-1e76a05217aa	Morganne	Blinde	mblindet@sohu.com	2019-08-08	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1969-02-16	EMPLOYEE
c75aab46-1648-41cf-8fd6-969c8ec3b6b6	Mario	Deegin	mdeeginu@jimdo.com	2013-06-17	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1980-04-06	CONSULTANT
ec4a60f6-d16c-4b1a-a24b-8bd9345b3f33	Nolie	Barnsdale	nbarnsdalev@macromedia.com	2025-01-10	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	2010-12-27	EMPLOYEE
5fc5dd3b-479f-4891-aae9-25a399e79f08	Cliff	Pendergrast	cpendergrastw@squidoo.com	2016-08-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1970-12-31	EMPLOYEE
e6c11cf6-6ae7-4f8b-9f20-d437493e5c6c	Stafford	Geibel	sgeibelx@4shared.com	2010-05-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1950-11-17	CONSULTANT
c7fd4a92-209a-4ad9-aaf5-d5aadca241b5	Burtie	Lethem	blethemy@mozilla.com	2022-05-27	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1973-05-28	EMPLOYEE
011ee2bc-4357-48af-852f-6313bfe6b1a5	Chanda	Perone	cperonez@ycombinator.com	2014-10-23	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1976-03-29	EMPLOYEE
e38dd794-11cb-40cd-bd4f-34af880f62bb	Cyrillus	Masser	cmasser10@senate.gov	2017-08-29	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1977-05-19	CONSULTANT
a3059215-ca3a-4691-80e4-711b08ef0ac7	Petronella	Girth	pgirth11@cnbc.com	2023-10-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1999-08-02	CONSULTANT
58663144-4711-437a-ac2b-ddbbea947344	Montgomery	Erik	merik12@163.com	2018-11-27	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	bd18c5a8-c0e6-4606-9ca2-a1e7ce43c78f	t	1960-12-21	CONSULTANT
5e1987b0-1968-487e-aa8a-85522b89f0d0	Baldwin	Conquest	bconquest13@163.com	2016-07-19	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	d109c83b-d886-41da-8ced-59877801f8dd	91fb911b-e1d6-4169-b9c7-1acbe6aa3650	t	1955-09-13	CONSULTANT
848e8bd1-9eb8-4d20-9756-e5e1210cdca5	Adena	Laurenson	alaurenson0@cbslocal.com	2015-04-27	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	2003-09-23	EMPLOYEE
f4c39a0d-26f1-43ad-814d-5c218892dfd9	Lexine	Meddings	lmeddings1@bing.com	2020-10-31	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1986-06-06	CONSULTANT
86312021-6979-43a8-8bd3-1285254e2e20	Trevor	Bothe	tbothe2@smugmug.com	2024-04-04	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1974-07-03	EMPLOYEE
6f553898-6964-4680-9bdb-736e799ab4a1	Sharon	Rignoldes	srignoldes3@1und1.de	2016-07-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1991-12-25	EMPLOYEE
4b1a14db-19fc-4d3b-b588-a8bfaedf9de3	Elle	Aronov	earonov4@163.com	2024-11-29	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1984-10-14	CONSULTANT
c0dd27ea-425c-4a89-a645-8a64e018bf30	Meghann	Willman	mwillman5@jalbum.net	2023-05-25	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1961-02-03	CONSULTANT
8b40c599-aaeb-40a7-b65d-56d9efb71665	Magnum	Olliffe	molliffe6@hugedomains.com	2014-01-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1999-03-01	EMPLOYEE
22c5f381-ce3e-4b13-b963-5189d4d0b8e0	Chrissy	Cafferky	ccafferky7@quantcast.com	2018-09-30	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1984-04-30	CONSULTANT
100419fd-ece2-46d8-a626-922279725491	Bert	Kadwallider	bkadwallider8@deviantart.com	2020-04-16	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1973-04-21	CONSULTANT
b7995e4d-c689-4c65-978a-f8d2ae2a58ba	Theresita	Golda	tgolda9@auda.org.au	2018-09-24	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1997-11-18	EMPLOYEE
2e34c198-cced-4282-841a-5c7402264b00	Josi	Meaddowcroft	jmeaddowcrofta@diigo.com	2021-10-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1954-07-20	EMPLOYEE
25e81adc-4866-4b88-93da-f5bcd21f43a9	Kylynn	Malafe	kmalafeb@engadget.com	2016-12-11	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1982-03-31	CONSULTANT
3a5ecba3-2cc9-4624-9ba7-372abdccf47d	Lottie	Concklin	lconcklinc@auda.org.au	2012-09-12	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1968-03-01	EMPLOYEE
626b1d23-241a-4f61-a8a9-19c1646eaf55	Herbie	Butterfill	hbutterfilld@hexun.com	2020-05-15	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1978-07-27	CONSULTANT
0c11eae4-071d-4db7-8bbc-e1b64b82c7ff	Alisun	Kewzick	akewzicke@quantcast.com	2018-06-18	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1998-07-10	EMPLOYEE
1f1fc414-eab5-47ed-b68e-8fd4f646d2af	Brockie	Diggles	bdigglesf@nyu.edu	2022-11-26	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1957-07-17	CONSULTANT
525ea0ae-471a-4068-b979-b065b9cc72c3	Rowena	Powter	rpowterg@w3.org	2014-05-22	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1998-09-04	EMPLOYEE
3b760138-7112-4d79-be82-b0adc3f26c58	Barbara	Milbourne	bmilbourneh@wisc.edu	2010-04-22	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1996-02-09	EMPLOYEE
69e6ceb8-0ac3-4123-9779-3d73f61d265a	Daniel	Gallen	dgalleni@google.it	2011-01-15	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1953-07-30	EMPLOYEE
dd9c9f17-36e9-40e0-9d10-2aec1326cea2	Pauletta	Jurczyk	pjurczykj@people.com.cn	2016-08-03	$2b$10$BEq7h8fqsB9gIXXsYMYFgulpP6JBCuptv6zJ5gfMOo6IyUPqe2MjO	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	e7a7f279-b879-4797-a097-857403f4fbd4	ef452b16-a683-414d-9231-1322833abda3	t	1963-01-07	CONSULTANT
3c9b8e79-dc4e-4e3f-9b17-7be377ec9ccc	Brody	Bussens	bbussensk@yellowbook.com	2023-08-31	$2b$10$h.b141veoNJM2ofQKVozuOH2AKaaX.3.ftyreW.8./ATYQu.KC4CC	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	f	1995-01-23	EMPLOYEE
6c7102cd-60e7-402e-996f-c86803c9bebf	Maricela	de la Torre	maricela@si.com	2024-09-10	$2b$10$LpAuJZJLi1mPzWgpdS5Cbe3myKvhARR/B5XEjFlYyUBEkqr1KBia2	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	f	2001-06-05	EMPLOYEE
8640bb7a-f3d5-4862-a041-d3117dab8a01	Sonia	Sanchez	sonia@si.com	2025-11-10	$2b$10$0lUpOC34Sb913hWhHcEgZuJFL/zZiHGKhdS.hGIKQzgaKbi0II4Ay	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	f	2003-02-20	CONSULTANT
bfc071d3-39cb-4004-a88c-d38cf598da4b	Jose	juarez	jose@si.com	2025-11-10	$2b$10$R.l7Ndxh/LAgA5aRn.DpdOCY8TPs60VfTsZD8LS3QDlqmcCDloLge	4b16aead-2cf2-4311-bee7-1ef97f6ed4b6	9d948910-fdcc-4fca-874b-5964c9895ec0	0ee2602c-3bf0-47ae-8bc5-5a9391a3fa09	t	2007-03-08	EMPLOYEE
\.


--
-- TOC entry 4939 (class 2606 OID 18943)
-- Name: balances balances_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.balances
    ADD CONSTRAINT balances_pkey PRIMARY KEY (id);


--
-- TOC entry 4941 (class 2606 OID 18945)
-- Name: balances balances_user_timeoff_year_unique; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.balances
    ADD CONSTRAINT balances_user_timeoff_year_unique UNIQUE (user_id, time_off_type_id, year);


--
-- TOC entry 4943 (class 2606 OID 18947)
-- Name: contract_time_off_types contract_time_off_types_contract_type_time_off_type_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.contract_time_off_types
    ADD CONSTRAINT contract_time_off_types_contract_type_time_off_type_id_key UNIQUE (contract_type, time_off_type_id);


--
-- TOC entry 4945 (class 2606 OID 18949)
-- Name: contract_time_off_types contract_time_off_types_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.contract_time_off_types
    ADD CONSTRAINT contract_time_off_types_pkey PRIMARY KEY (id);


--
-- TOC entry 4947 (class 2606 OID 18951)
-- Name: countries countries_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.countries
    ADD CONSTRAINT countries_name_key UNIQUE (name);


--
-- TOC entry 4949 (class 2606 OID 18953)
-- Name: countries countries_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.countries
    ADD CONSTRAINT countries_pkey PRIMARY KEY (id);


--
-- TOC entry 4951 (class 2606 OID 18955)
-- Name: holidays holidays_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.holidays
    ADD CONSTRAINT holidays_pkey PRIMARY KEY (id);


--
-- TOC entry 4953 (class 2606 OID 18957)
-- Name: offices offices_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.offices
    ADD CONSTRAINT offices_pkey PRIMARY KEY (id);


--
-- TOC entry 4955 (class 2606 OID 18959)
-- Name: policies policies_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT policies_pkey PRIMARY KEY (id);


--
-- TOC entry 4959 (class 2606 OID 18961)
-- Name: policy_rules policy_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.policy_rules
    ADD CONSTRAINT policy_rules_pkey PRIMARY KEY (id);


--
-- TOC entry 4961 (class 2606 OID 18963)
-- Name: roles roles_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_name_key UNIQUE (name);


--
-- TOC entry 4963 (class 2606 OID 18965)
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- TOC entry 4965 (class 2606 OID 18967)
-- Name: rule_types rule_types_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.rule_types
    ADD CONSTRAINT rule_types_pkey PRIMARY KEY (id);


--
-- TOC entry 4967 (class 2606 OID 18969)
-- Name: time_off_requests time_off_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.time_off_requests
    ADD CONSTRAINT time_off_requests_pkey PRIMARY KEY (id);


--
-- TOC entry 4969 (class 2606 OID 18971)
-- Name: time_off_types time_off_types_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.time_off_types
    ADD CONSTRAINT time_off_types_name_key UNIQUE (name);


--
-- TOC entry 4971 (class 2606 OID 18973)
-- Name: time_off_types time_off_types_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.time_off_types
    ADD CONSTRAINT time_off_types_pkey PRIMARY KEY (id);


--
-- TOC entry 4957 (class 2606 OID 18975)
-- Name: policies unique_policy_per_type; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT unique_policy_per_type UNIQUE (country_id, contract_type, time_off_type_id);


--
-- TOC entry 4973 (class 2606 OID 18977)
-- Name: user_holidays user_holiday_unique; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_holidays
    ADD CONSTRAINT user_holiday_unique UNIQUE (user_id, holiday_id, year);


--
-- TOC entry 4975 (class 2606 OID 18979)
-- Name: user_holidays user_holidays_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_holidays
    ADD CONSTRAINT user_holidays_pkey PRIMARY KEY (id);


--
-- TOC entry 4977 (class 2606 OID 18981)
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- TOC entry 4979 (class 2606 OID 18983)
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- TOC entry 5007 (class 2620 OID 18984)
-- Name: users trg_create_user_balances; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_create_user_balances AFTER INSERT ON public.users FOR EACH ROW EXECUTE FUNCTION public.create_user_balances();


--
-- TOC entry 4999 (class 2620 OID 18985)
-- Name: holidays trg_create_user_holidays_on_holiday_insert; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_create_user_holidays_on_holiday_insert AFTER INSERT ON public.holidays FOR EACH ROW EXECUTE FUNCTION public.create_user_holidays_on_holiday_insert();


--
-- TOC entry 5008 (class 2620 OID 18986)
-- Name: users trg_create_user_holidays_on_user_insert; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_create_user_holidays_on_user_insert AFTER INSERT ON public.users FOR EACH ROW EXECUTE FUNCTION public.create_user_holidays_on_user_insert();


--
-- TOC entry 5000 (class 2620 OID 18987)
-- Name: holidays trg_delete_user_holidays_on_holiday_delete; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_delete_user_holidays_on_holiday_delete AFTER DELETE ON public.holidays FOR EACH ROW EXECUTE FUNCTION public.delete_user_holidays_on_holiday_delete();


--
-- TOC entry 5002 (class 2620 OID 18988)
-- Name: policies trg_remove_current_year_balances_on_policy_delete; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_remove_current_year_balances_on_policy_delete AFTER DELETE ON public.policies FOR EACH ROW EXECUTE FUNCTION public.remove_current_year_balances_for_deleted_policy();


--
-- TOC entry 5004 (class 2620 OID 18989)
-- Name: time_off_requests trg_timeoff_approval; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_timeoff_approval AFTER UPDATE ON public.time_off_requests FOR EACH ROW EXECUTE FUNCTION public.update_balance_on_timeoff_approval();


--
-- TOC entry 5005 (class 2620 OID 18990)
-- Name: time_off_requests trg_timeoff_rejection; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_timeoff_rejection AFTER UPDATE ON public.time_off_requests FOR EACH ROW EXECUTE FUNCTION public.update_balance_on_timeoff_rejection();


--
-- TOC entry 5003 (class 2620 OID 18991)
-- Name: policy_rules trg_update_balances_on_policy_rule; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_update_balances_on_policy_rule AFTER INSERT OR DELETE OR UPDATE ON public.policy_rules FOR EACH ROW EXECUTE FUNCTION public.trg_update_balances_policy_rule();


--
-- TOC entry 5006 (class 2620 OID 18992)
-- Name: time_off_requests trg_update_pending_on_insert; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_update_pending_on_insert AFTER INSERT ON public.time_off_requests FOR EACH ROW EXECUTE FUNCTION public.update_pending_on_timeoff_request();


--
-- TOC entry 5001 (class 2620 OID 18993)
-- Name: holidays trg_update_user_holidays_on_holiday_update; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_update_user_holidays_on_holiday_update AFTER UPDATE ON public.holidays FOR EACH ROW EXECUTE FUNCTION public.update_user_holidays_on_holiday_update();


--
-- TOC entry 4980 (class 2606 OID 18994)
-- Name: balances balances_time_off_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.balances
    ADD CONSTRAINT balances_time_off_type_id_fkey FOREIGN KEY (time_off_type_id) REFERENCES public.time_off_types(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 4981 (class 2606 OID 18999)
-- Name: balances balances_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.balances
    ADD CONSTRAINT balances_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 4982 (class 2606 OID 19004)
-- Name: contract_time_off_types contract_time_off_types_time_off_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.contract_time_off_types
    ADD CONSTRAINT contract_time_off_types_time_off_type_id_fkey FOREIGN KEY (time_off_type_id) REFERENCES public.time_off_types(id) ON DELETE CASCADE;


--
-- TOC entry 4983 (class 2606 OID 19009)
-- Name: holidays holidays_country_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.holidays
    ADD CONSTRAINT holidays_country_id_fkey FOREIGN KEY (country_id) REFERENCES public.countries(id) ON DELETE CASCADE;


--
-- TOC entry 4984 (class 2606 OID 19014)
-- Name: offices offices_country_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.offices
    ADD CONSTRAINT offices_country_id_fkey FOREIGN KEY (country_id) REFERENCES public.countries(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 4985 (class 2606 OID 19019)
-- Name: policies policies_country_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT policies_country_id_fkey FOREIGN KEY (country_id) REFERENCES public.countries(id) ON DELETE CASCADE;


--
-- TOC entry 4986 (class 2606 OID 19024)
-- Name: policies policies_time_off_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT policies_time_off_type_id_fkey FOREIGN KEY (time_off_type_id) REFERENCES public.time_off_types(id) ON DELETE CASCADE;


--
-- TOC entry 4987 (class 2606 OID 19029)
-- Name: policy_rules policy_rules_policy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.policy_rules
    ADD CONSTRAINT policy_rules_policy_id_fkey FOREIGN KEY (policy_id) REFERENCES public.policies(id) ON DELETE CASCADE;


--
-- TOC entry 4988 (class 2606 OID 19034)
-- Name: policy_rules policy_rules_rule_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.policy_rules
    ADD CONSTRAINT policy_rules_rule_type_id_fkey FOREIGN KEY (rule_type_id) REFERENCES public.rule_types(id) ON DELETE CASCADE;


--
-- TOC entry 4989 (class 2606 OID 19039)
-- Name: rule_types rule_types_time_off_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.rule_types
    ADD CONSTRAINT rule_types_time_off_type_id_fkey FOREIGN KEY (time_off_type_id) REFERENCES public.time_off_types(id) ON DELETE CASCADE;


--
-- TOC entry 4990 (class 2606 OID 19044)
-- Name: time_off_requests time_off_requests_office_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.time_off_requests
    ADD CONSTRAINT time_off_requests_office_id_fkey FOREIGN KEY (office_id) REFERENCES public.offices(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- TOC entry 4991 (class 2606 OID 19049)
-- Name: time_off_requests time_off_requests_time_off_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.time_off_requests
    ADD CONSTRAINT time_off_requests_time_off_type_id_fkey FOREIGN KEY (time_off_type_id) REFERENCES public.time_off_types(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 4992 (class 2606 OID 19054)
-- Name: time_off_requests time_off_requests_user_holiday_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.time_off_requests
    ADD CONSTRAINT time_off_requests_user_holiday_id_fkey FOREIGN KEY (user_holiday_id) REFERENCES public.user_holidays(id) ON DELETE SET NULL;


--
-- TOC entry 4993 (class 2606 OID 19059)
-- Name: time_off_requests time_off_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.time_off_requests
    ADD CONSTRAINT time_off_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 4994 (class 2606 OID 19064)
-- Name: user_holidays user_holidays_holiday_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_holidays
    ADD CONSTRAINT user_holidays_holiday_id_fkey FOREIGN KEY (holiday_id) REFERENCES public.holidays(id) ON DELETE SET NULL;


--
-- TOC entry 4995 (class 2606 OID 19069)
-- Name: user_holidays user_holidays_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_holidays
    ADD CONSTRAINT user_holidays_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- TOC entry 4996 (class 2606 OID 19074)
-- Name: users users_country_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_country_id_fkey FOREIGN KEY (country_id) REFERENCES public.countries(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- TOC entry 4997 (class 2606 OID 19079)
-- Name: users users_office_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_office_id_fkey FOREIGN KEY (office_id) REFERENCES public.offices(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- TOC entry 4998 (class 2606 OID 19084)
-- Name: users users_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON UPDATE CASCADE ON DELETE SET NULL;


-- Completed on 2025-11-12 08:47:58

--
-- PostgreSQL database dump complete
--

\unrestrict 5qRMWjuA2eNmMCMS7wfVJUMznQFneGjg20XcLdcSGWpTIXiTgc3v8YqYA1rhKAe

